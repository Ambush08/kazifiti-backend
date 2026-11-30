import { AppError } from "../errors/AppError.js";
import { RequestEmployer } from "./employerAuth.js";
import { Response, NextFunction } from "express";




const requireCompany = (req: RequestEmployer, res: Response, next: NextFunction) => {
    if(!req.companyId) throw new AppError(403, "Create a company profile before posting jobs");

    next();
}



export default requireCompany;