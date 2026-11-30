import { AppError } from "../errors/AppError.js";
import { getUserQuery } from "../services/user/users.services.js";
import { RequestAuth } from "./authenticate.js";
import { Response, NextFunction } from "express";


export interface RequestEmployer extends RequestAuth {
  companyId?: string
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
    if (error instanceof Error) {
      throw new AppError(404, "Not authorized");
    }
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

  req.companyId = dbUser.companies[0].id;

  console.log(req.companyId)

  next();
};


export default employerAuth;