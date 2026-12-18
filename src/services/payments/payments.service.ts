import db from "../../db/index.js";
import { payments } from "../../db/schema/payments.schema.js";
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { subscriptions } from "../../db/schema/subscription.schema.js";
import { AppError } from "../../errors/AppError.js";
import { plans } from "../../db/schema/plans.schema.js";
import { users } from "../../db/schema/users.schema.js";


type CompletePayment = {
  checkoutRequestId: string;
  transactionReference?: string;
  paidAmount?: number;
};

type SuccessfulPaymentData = {
  checkoutRequestId: string;
  userId?: string;
  transactionReference?: string;
  paidAmount?: number;
};

//Create payment service
export const startPaymentService = async (userId: string, planId: string) => {
  try {
    return await db.transaction(async (tx) => {
      //Get the current plan
      const [plan] = await tx
        .select({ id: plans.id, price: plans.price })
        .from(plans)
        .where(eq(plans.id, planId))
        .limit(1);

      if (!plan) throw new AppError(404, "Plan not found");

      //Update subscriptions status
      await tx
        .update(subscriptions)
        .set({
          status: "expired",
        })
        .where(
          and(
            eq(subscriptions.userId, userId),
            eq(subscriptions.status, "active"),
            lte(subscriptions.endDate, new Date()),
          ),
        );

      //Check for existing subscription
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

      //Downgrade user account status
      await tx
        .update(users)
        .set({
          accountType: "basic",
        })
        .where(and(eq(users.id, userId), eq(users.accountType, "premium")));

      //  create a pending subscription
      const [subscription] = await tx
        .insert(subscriptions)
        .values({ userId, planId })
        .returning();

      //Create a new pending payment
      const [payment] = await tx
        .insert(payments)
        .values({
          subscriptionId: subscription.id,
          userId,
          amount: plan.price,
          method: "mpesa",
        })
        .returning();

      return { subscription, payment };
    });
  } catch (err: any) {
    if ((err.code ?? err.cause?.code) === "23505") {
      throw new AppError(
        409,
        "You already have an active or pending subscription",
      );
    }
    throw err;
  }
};

//Settle sccessful payment from callback or query
export const settleSuccessfulPaymentService = async (data: SuccessfulPaymentData) => {
  const now = new Date();
  return await db.transaction(async (tx) => {
    const [payment] = await tx
      .select()
      .from(payments)
      .where(eq(payments.checkoutRequestId, data.checkoutRequestId))
      .for("update")
      .limit(1);

    //Payment not found
    if (!payment) return { processed: false as const, paymentStatus: null, reason: "not_found" };

    //User mismatch
    if (data.userId && payment.userId !== data.userId)
      throw new AppError(403, "Forbidden");

    //Payment mismatch
    if (
      data.paidAmount !== undefined &&
      Number(payment.amount) !== data.paidAmount
    ) {
      return { processed: false as const, paymentStaus: payment.status, reason: "amount_mismatch" };
    }

    //Invalid payment status
    if(payment.status !== 'pending' && payment.status !== 'successful'){
      return { processed: false, paymentStatus: payment.status, reason: 'Invalid_payment_status'}
    }

    //Mark successful payment or backfill receipt from the callback
    if (payment.status === "pending") {
      await tx
        .update(payments)
        .set({
          status: "successful",
          transactionReference: data.transactionReference ?? null,
          paidAt: now,
        })
        .where(eq(payments.id, payment.id));
    } else if (payment.status === "successful") {
      if (data.transactionReference && !payment.transactionReference) {
        await tx
        .update(payments)
        .set({
          transactionReference: data.transactionReference,
        })
        .where(
          eq(payments.id, payment.id)
        );
      }
    } else {
      return { processed: false as const, reason: "invalid_status" };
    }


    //Activate the subscription status
    const [row] = await tx
    .select({ subscription: subscriptions, planDays: plans.durationDays})
    .from(subscriptions)
    .innerJoin(plans, eq(plans.id, subscriptions.planId))
    .where(
      eq(subscriptions.id, payment.subscriptionId)
    )
    .for('update')
      .limit(1);


    let status = row.subscription.status;

    let endDate = row.subscription.endDate;


    if(row && status === 'pending'){
      status = 'active';
      endDate = new Date(now.getTime() + row.planDays * 86_400_000);

      await tx
      .update(subscriptions)
      .set({
        status,
        startDate: now,
        endDate
      })
      .where(
        eq(subscriptions.id, row.subscription.id),
      )
    }


    //Upgrade user account to premium only if a live subscription exists
    const eligible = status === 'active' && !!endDate && endDate > now;

    if(eligible){
      await tx
      .update(users)
      .set({
        accountType: 'premium'
      })
      .where(
        eq(users.id, payment.userId)
      )
    }


    return {
      processed: true as const,
      paymentStatus: 'successful',
      eligible,
      paymentId: payment.id,
      subscriptionId: row.subscription.id
    }
  });
};

//Update successfull payment service from callback
/*export const updateSuccessfullPaymentService = async (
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
          data.paidAmount !== undefined
            ? eq(payments.amount, data.paidAmount)
            : undefined,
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

    const [user] = await tx
      .update(users)
      .set({
        accountType: "premium",
      })
      .where(eq(users.id, payment.userId))
      .returning();

    return { processed: true as const, payment, subscription, user };
  });
};*/

//Update successful payment by checkout request id from mpesa query
/*export const updatePaymentService = async (
  checkoutRequestId: string,
  //planId: string    GET THE PRICE FROM THE DB)
) => {
  return await db.transaction(async (tx) => {
    const [payment] = await tx
      .update(payments)
      .set({
        status: "successful",
        paidAt: new Date(),
      })
      .where(
        and(
          eq(payments.checkoutRequestId, checkoutRequestId),
          eq(payments.status, "pending"),
        ),
      )
      .returning();

    if (!payment) return;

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

    const [user] = await tx
      .update(users)
      .set({
        accountType: "premium",
      })
      .where(eq(users.id, payment.userId))
      .returning();

    return { payment, subscription, user };
  });
};*/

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
export const cancelledPaymentService = async (checkoutRequestId: string) => {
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

//Attach checkout request id service
export const attachCheckOutRequestIdService = async (
  paymentId: string,
  checkoutRequestId: string,
) => {
  await db
    .update(payments)
    .set({
      checkoutRequestId,
    })
    .where(eq(payments.id, paymentId));
};

//Abandon payment service
export const abandonPaymentService = async (
  paymentId: string,
  checkoutRequestId?: string,
) => {
  await db.transaction(async (tx) => {
    const [payment] = await tx
      .update(payments)
      .set({
        status: "failed",
      })
      .where(
        and(
          eq(payments.id, paymentId),
          eq(payments.status, "pending"),
          checkoutRequestId
            ? eq(payments.checkoutRequestId, checkoutRequestId)
            : undefined,
        ),
      )
      .returning();

    if (!payment) return;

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

    return { payment, subscription };
  });
};

//Get payment user id and status pending
export const getPaymentByIdService = async (
  paymentId: string,
  userId: string,
) => {
  const payment = await db.query.payments.findFirst({
    where: and(eq(payments.id, paymentId), eq(payments.userId, userId)),
  });

  if (!payment) throw new AppError(404, "Payment not found");

  return payment;
};

//Fill the trnsaction reference number when callback arrives
/*export const backFillReceiptService = async (
  checkoutId: string,
  receipt: string,
) => {
  const [payment] = await db
    .update(payments)
    .set({
      transactionReference: receipt,
    })
    .where(
      and(
        eq(payments.checkoutRequestId, checkoutId),
        eq(payments.status, "successful"),
      ),
    )
    .returning();

  if (!payment) return { procesed: true as const };

  return payment;
};*/

//Get active subscription service
export const getActiveSubscriptionService = async (userId: string) => {
  const [subsciription] = await db
    .select({
      id: subscriptions.id,
      planId: subscriptions.planId,
      status: subscriptions.status,
      endDate: subscriptions.endDate,
    })
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.userId, userId),
        eq(subscriptions.status, "active"),
        gte(subscriptions.endDate, new Date()),
      ),
    )
    .limit(1);

  if (!subsciription) throw new AppError(404, "Subscription not found");

  return subsciription;
};


//Get payment by checkout request id
export const getPaymentByCheckoutRequestId = async(checkoutRequestId: string) => {
  const [payment] = await db
  .select()
  .from(payments)
  .where(
    eq(payments.checkoutRequestId, checkoutRequestId)
  )
  .limit(1);

  if(!payment) throw new AppError(404, 'Payment not found.')

  return payment;
}
