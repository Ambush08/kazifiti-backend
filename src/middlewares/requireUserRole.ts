import { AppError } from "../errors/AppError.js";
import { RequestAuth } from "./authenticate.js";
import { Response, NextFunction } from "express";
import * as userServices from "../services/user/users.services.js";

const requireUserRole = async (
  req: RequestAuth,
  res: Response,
  next: NextFunction,
) => {
  const userId = req.user?.userId;

  if (!userId) throw new AppError(401, "Not authorized");

  let user: Awaited<ReturnType<typeof userServices.getUserQuery>> | null = null;

  try {
    user = await userServices.getUserQuery(userId);
  } catch (error) {
    if (error instanceof AppError && error.statusCode === 404){
      throw new AppError(404, "User not found");
    }

    throw error;
  }

  if (user?.tokenVersion !== req.user?.tokenVersion)
    throw new AppError(401, "Unauthorized");

  if (user?.role !== "user") {
    req.log.warn(
      { userId: user?.id, path: req.path },
      "Employer access denied",
    );

    throw new AppError(403, 'Forbidden')
  }


  next();
};



export default requireUserRole;
