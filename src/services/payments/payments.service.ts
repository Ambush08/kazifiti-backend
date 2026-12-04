import db from "../../db/index.js";
import { payments } from "../../db/schema/payments.schema.js";
import { and, eq, inArray } from "drizzle-orm";
import { subscriptions } from "../../db/schema/subscription.schema.js";
import { getPlanByIdService } from "../plans/plans.service.js";
import { AppError } from "../../errors/AppError.js";

type CompletePayment = {
  checkoutRequestId: string;
  transactionReference: string;
  paidAmount: number;
};

//Create payment service
export const startPaymentService = async (
  userId: string,
  planId: string,
  checkoutRequestId: string,
) => {
  const plan = await getPlanByIdService(planId);

  if (!plan) throw new AppError(404, "Plan not found");

  try {
    return await db.transaction(async (tx) => {
      await tx
        .update(subscriptions)
        .set({
          status: "expired",
        })
        .where(
          and(
            eq(subscriptions.userId, userId),
            eq(subscriptions.status, "active"),
            eq(subscriptions.endDate, new Date()),
          ),
        )
        .returning();

      const [existing] = await tx
        .select({ id: subscriptions.id })
        .from(subscriptions)
        .where(
          and(
            eq(subscriptions.userId, userId),
            inArray(subscriptions.status, ["pending", "active"]),
          ),
        )
        .limit(1);

      if (existing)
        throw new AppError(
          409,
          "You already have an active or pending subscription",
        );

      const [subscription] = await tx
        .insert(subscriptions)
        .values({ userId, planId })
        .returning();

      const [payment] = await tx
        .insert(payments)
        .values({
          subscriptionId: subscription.id,
          userId,
          amount: plan.price,
          method: "mpesa",
          checkoutRequestId,
        })
        .returning();

      return { subscription, payment };
    });
  } catch (err: any) {
    if (err.code === "23505") {
      throw new AppError(
        409,
        "You already have an active or pending subscription",
      );
    }
    throw err;
  }
};

//Update successfull payment service
export const updateSuccessfullPaymentService = async (
  data: CompletePayment,
) => {
  return db.transaction(async (tx) => {
    const [payment] = await tx
      .update(payments)
      .set({
        status: "successful",
        paidAt: new Date(),
        transactionReference: data.transactionReference,
      })
      .where(
        and(
          eq(payments.checkoutRequestId, data.checkoutRequestId),
          eq(payments.status, "pending"),
          eq(payments.amount, data.paidAmount),
        ),
      )
      .returning();

    if (!payment) {
      return { processed: false as const };
    }

    const startDate = new Date();
    const endDate = new Date(startDate.getTime() + 30 * 24 * 60 * 60 * 1000);

    const [subscription] = await tx
      .update(subscriptions)
      .set({
        status: "active",
        startDate,
        endDate,
      })
      .where(
        and(
          eq(subscriptions.id, payment.subscriptionId),
          eq(subscriptions.status, "pending"),
        ),
      )
      .returning();

    return { processed: true as const, payment, subscription };
  });
};

//Failed payment service
export const failedPaymentService = async (chackoutRequestId: string) => {
  return await db.transaction(async (tx) => {
    const [payment] = await tx
      .update(payments)
      .set({
        status: "failed",
      })
      .where(
        and(
          eq(payments.checkoutRequestId, chackoutRequestId),
          eq(payments.status, "pending"),
        ),
      )
      .returning();

    if (!payment) return { processed: false as const };

    const [subscription] = await tx

      .update(subscriptions)
      .set({
        status: "cancelled",
      })
      .where(
        and(
          eq(subscriptions.id, payment.subscriptionId),
          eq(subscriptions.status, "pending"),
        ),
      )
      .returning();

    return { processed: true as const, payment, subscription };
  });
};

//Cancelled payment service
export const cancelledPaymentServoice = async (checkoutRequestId: string) => {
  return await db.transaction(async (tx) => {
    const [payment] = await tx
      .update(payments)
      .set({
        status: "cancelled",
      })
      .where(
        and(
          eq(payments.checkoutRequestId, checkoutRequestId),
          eq(payments.status, "pending"),
        ),
      )
      .returning();

    if (!payment) return { processed: true as const };

    const [subscription] = await tx
      .update(subscriptions)
      .set({
        status: "cancelled",
      })
      .where(
        and(
          eq(subscriptions.id, payment.subscriptionId),
          eq(subscriptions.status, "pending"),
        ),
      )
      .returning();

    return { processed: true as const, payment, subscription };
  });
};
