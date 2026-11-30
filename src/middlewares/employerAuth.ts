import { AppError } from "../errors/AppError.js";
import { getUserQuery } from "../services/user/users.services.js";
import { RequestAuth } from "./authenticate.js";
import { Response, NextFunction } from "express";

export interface RequestEmployer extends RequestAuth {
  companyId?: string;
}

const employerAuth = async (
  req: RequestEmployer,
  res: Response,
  next: NextFunction,
) => {
  const user = req.user;

  if (!user) throw new AppError(401, "Unauthorized");

  let dbUser: Awaited<ReturnType<typeof getUserQuery>> | null = null;

  try {
    dbUser = await getUserQuery(user.userId);
  } catch (error) {
    if (error instanceof AppError && error.statusCode === 404) {
      throw new AppError(401, "Unauthorized", { cause: error });
    }
    throw error;
  }

  if (dbUser?.tokenVersion !== user.tokenVersion) {
    throw new AppError(401, "Unauthorized");
  }

  if (dbUser.role !== "employer") {
    req.log.warn(
      { userId: dbUser?.id, path: req.path },
      "Employer access denied",
    );
    throw new AppError(403, "Forbidden");
  }

  req.companyId = dbUser.company?.id;

  console.log(req.companyId);

  next();
};

export default employerAuth;
