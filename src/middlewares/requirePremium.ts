import { AppError } from "../errors/AppError.js";
import { getActiveSubscriptionService } from "../services/payments/payments.service.js";
import { getUserQuery } from "../services/user/users.services.js";
import { RequestAuth } from "./authenticate.js";
import { Response, NextFunction } from "express";

export const requirePremium = async (
  req: RequestAuth,
  res: Response,
  next: NextFunction,
) => {
  try{
    if (!req.user) throw new AppError(401, "Unauthorized");

    const subscription = await getActiveSubscriptionService(req.user.userId);

    if (
      !subscription ||
      subscription.status !== "active" ||
      !subscription.endDate ||
      subscription.endDate <= new Date()
    ) {
      throw new AppError(403, "An active subscription is required. Upgrade your account to continue");
    }

    next();
  } catch (err) {
    next(err);
  }
};
