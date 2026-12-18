import * as paymentService from "../../services/payments/payments.service.js";
import axios from "axios";
import { Response } from "express";
import { RequestPayment } from "../../middlewares/accessToken.js";
import { AppError } from "../../errors/AppError.js";
import getTimestamp from "../../utils/timeStamp.js";
import env from "../../env.js";
import { getPlanByIdService } from "../../services/plans/plans.service.js";
import { z } from "zod";
import { logger } from "../../utils/logger.js";

const paymentIdParams = z.object({ paymentId: z.uuid() });

//Initialize stk push
export const initLipaNaMpesa = async (req: RequestPayment, res: Response) => {
  try {
    const userId = req.user?.userId;

    if (!userId) throw new AppError(401, "Unauthorized");

    const { number, planId } = req.body;

    const plan = await getPlanByIdService(planId);

    if (!plan) throw new AppError(404, "Plan not found");

    //Create a pending payment and subscription in the DB
    const { payment } = await paymentService.startPaymentService(
      userId,
      planId,
    );

    const phoneNumber = number.replace(/^0/, "254");

    const timeStamp = getTimestamp();

    const token = req.accessToken;

    if (!token) throw new AppError(502, "Unable to reach payment provider");

    const url = env.mpesaStkPushUrl;

    const password = Buffer.from(
      `${env.businessShortcode}${env.mpesaPasskey}${timeStamp}`,
    ).toString("base64");

    const callbackUrl = env.mpesaCallbackUrl;

    const payload = {
      BusinessShortCode: env.businessShortcode,
      Password: password,
      Timestamp: timeStamp,
      TransactionType: "CustomerPayBillOnline",
      Amount: plan.price,
      PartyA: phoneNumber,
      PartyB: env.businessShortcode,
      PhoneNumber: phoneNumber,
      CallBackURL: callbackUrl,
      AccountReference: "kazifiti",
      TransactionDesc: "Subscription",
    };

    try {
      req.log.info(
        { host: new URL(url).host, shortcode: env.businessShortcode },
        "STK push target",
      );

      const response = await axios.post(url, payload, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        timeout: 15_000,
      });

      const data = response.data;

      //Validate response code
      if (
        data.ResponseCode !== undefined &&
        data.ResponseCode !== "0" &&
        data?.ResponseDescription
      ) {
        req.log.error(
          { paymentId: payment.id, desc: data.ResponseDescription },
          "Daraja rejected STK push",
        );

        await paymentService.abandonPaymentService(payment.id);

        throw new AppError(502, "Unable to start payment. Please try again.");
      }

      if (data.ResponseCode !== "0") {
        return res.status(202).json({
          status: "uncertain",
          paymentId: payment.id,
          message:
            "We couldn't confirm the payment prompt was sent. Check your phone and M-Pesa messages before trying again.",
        });
      }

      //Check for missing checkout request id
      if (!data.CheckoutRequestID) {
        req.log.error(
          { paymentId: payment.id, merchantRequestId: data.MerchantRequestID },
          "Missing_checkout_request_id",
        );

        return res.status(202).json({
          status: "uncertain",
          paymentId: payment.id,
          message:
            "We couldn't confirm the payment prompt was sent. Check your phone before trying again.",
        });
      }

      //Update checkout request id in payments tables
      await paymentService.attachCheckOutRequestIdService(
        payment.id,
        data.CheckoutRequestID,
      );
    } catch (error) {
      if (axios.isAxiosError(error)) {
        req.log.error(
          { status: error.response?.status, data: error.response?.data },
          "Daraja STK push rejected",
        );
      } else {
        req.log.error({ err: error }, "Failed to initialize mpesa stk push");
      }
      await paymentService.abandonPaymentService(payment.id);

      throw new AppError(502, "Unable to start payment");
    }

    return res.status(200).json({
      message: "Check your phone to complete payment",
      payment: payment.id,
    });
  } catch (error) {
    if (error instanceof AppError) throw error;

    req.log.error({ err: error }, "Failed to initalize mpesa stk push");

    throw new AppError(500, "Internal server error");
  }
};

//Handle mpesa callback
export const handleMpesaCallback = async (
  req: RequestPayment,
  res: Response,
) => {
  try {
    const data = req.body;
    
    const mask = (id: string) => `${id.slice(0, 8)}…${id.slice(-4)}`;
    req.log.info(
      { checkoutRef: mask(data.checkoutRequestId) },
      "Mpesa callback received",
    );

    const callbackData = data.Body?.stkCallback;

    if (!callbackData) {
      req.log.warn({ reason: req.body }, "Malformed mpesa callback");
      return res.status(200).json({ ResultCode: 0, ResultDesc: "Accepted" });
    }

    const checkoutRequestId = callbackData.CheckoutRequestID;

    //Check if payment with checkout request id exisits in db
    const payment =
      await paymentService.getPaymentByCheckoutRequestId(checkoutRequestId);

    if (!payment) throw new AppError(404, "Payment not found");

    //Check for payment status that it is indeed pending
    if (payment.status !== "pending" && payment.status !== "successful") {
      return res.status(200).json({ ResultCode: 0, ResultDesc: "Accepted" });
    }

    if (callbackData.ResultCode === 0) {
      const items: { Name: string; Value?: string | number }[] =
        callbackData.CallbackMetadata?.Item ?? [];
      const get = (name: string) => items.find((i) => i.Name === name)?.Value;

      const receipt = get("MpesaReceiptNumber");
      const amount = Number(get("Amount"));

      if (!receipt || !isFinite(amount)) {
        req.log.error(
          { err: checkoutRequestId },
          "Success callback missing amount or receipt number",
        );
        return res.status(200).json({
          message: "Success callback missing amount or receipt number",
        });
      }

      await paymentService.settleSuccessfulPaymentService({
        checkoutRequestId,
        transactionReference: String(receipt),
        paidAmount: amount,
        userId: req.user?.userId,
      });
    } else if (callbackData.ResultCode === 1032) {
      req.log.info({ checkoutRequestId }, "Cancelled callback");
      await paymentService.cancelledPaymentService(checkoutRequestId);
    } else {
      req.log.info({ reason: "payment_failed" }, "Payment failed");

      await paymentService.failedPaymentService(checkoutRequestId);
    }

    return res.status(200).json({
      code: callbackData.ResultCode,
      message: callbackData.ResultDesc,
    });
  } catch (error: any) {
    if (error instanceof AppError) throw error;

    const data = req.body.Body?.stkCallback;

    const pg = error.cause ?? error;
    logger.error(
      {
        checkoutRequestId: data.checkoutRequestId,
        code: pg.code,
        message: pg.message,
        detail: pg.detail,
        constraint: pg.constraint,
        column: pg.column,
      },
      "Mpesa callback processing failed",
    );

    req.log.error({ err: error }, "Mpesa callback processing failed");

    return res.status(200).json({ ResultCode: 0, ResultDesc: "Accepted" });
  }
};

//Reconcile mpesa payment
export const mpesaQueryHandler = async (req: RequestPayment, res: Response) => {
  try {
    const userId = req.user?.userId;

    if (!userId) throw new AppError(401, "Unauthorized");

    const result = paymentIdParams.safeParse(req.params);

    if (!result.success) throw new AppError(400, "Invalid payment id");

    const payment = await paymentService.getPaymentByIdService(
      result.data.paymentId,
      userId,
    );

    if (!payment) throw new AppError(404, "Payment not found");

    //Check for payment status
    if (payment.status !== "pending") {
      return res.status(200).json({ status: payment.status });
    }

    //Check for missing checkout request id
    const checkoutRequestId = payment.checkoutRequestId;
    if (!checkoutRequestId) {
      return res.status(200).json({ status: "pending" });
    }

    const timeStamp = getTimestamp();

    const token = req.accessToken;

    if (!token) throw new AppError(502, "Unable to reach payment provider");

    const queryUrl = env.queryUrl;

    const password = Buffer.from(
      `${env.businessShortcode}${env.mpesaPasskey}${timeStamp}`,
    ).toString("base64");

    const queryPayload = {
      BusinessShortCode: env.businessShortcode,
      Password: password,
      Timestamp: timeStamp,
      CheckoutRequestID: checkoutRequestId,
    };

    try {
      const { data } = await axios.post(queryUrl, queryPayload, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        timeout: 15_000,
      });

      const code = String(data.ResultCode);

      let status: "successful" | "cancelled" | "failed";

      const FAILURES = new Set(["1", "1037", "2001"]);

      req.log.info(
        { checkoutRequestId, code, desc: data.ResultDesc },
        "STK query result",
      );

      if (code === "0") {
        await paymentService.settleSuccessfulPaymentService({
          checkoutRequestId,
          userId: req.user?.userId,
        });
        status = "successful";
      } else if (code === "1032") {
        await paymentService.cancelledPaymentService(checkoutRequestId);
        status = "cancelled";
      } else if (FAILURES.has(code)) {
        await paymentService.abandonPaymentService(
          payment.id,
          checkoutRequestId,
        );
        status = "failed";
      } else {
        req.log.warn(
          { checkoutRequestId, code, desc: data.ResultDesc },
          "Unrecognized STK result",
        );
        return res.status(200).json({ status: "pending" });
      }

      return res.status(200).json({
        status,
        resultCode: code,
        message: data.ResultDesc,
      });
    } catch (error) {
      if (
        axios.isAxiosError(error) &&
        error.response?.data?.errorCode === "500.001.1001"
      ) {
        return res.status(200).json({ status: "pending" });
      }
      throw error;
    }
  } catch (error) {
    if (error instanceof AppError) throw error;

    if (axios.isAxiosError(error)) {
      req.log.error(
        { status: error.response?.status, data: error.response?.data },
        "Mpesa query url failed",
      );
    } else {
      req.log.error({ err: error }, "Failed to query mpesa url");
    }

    throw new AppError(502, "Unable to query mpesa");
  }
};
