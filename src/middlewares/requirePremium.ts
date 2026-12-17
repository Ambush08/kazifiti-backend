import { AppError } from "../errors/AppError.js";
import { getUserQuery } from "../services/user/users.services.js";
import { RequestAuth } from "./authenticate.js";
import { Response, NextFunction } from "express";

export const requirePremium = async (
  req: RequestAuth,
  res: Response,
  next: NextFunction,
) => {
  if (!req.user) throw new AppError(401, "Unauthorized");

  const user = await getUserQuery(req.user.userId);

  if (!user) throw new AppError(404, "User not found");

  if (user.accountType !== "premium")
    throw new AppError(403, "Forbidden. Upgrade your account to continue");

  next();
};
