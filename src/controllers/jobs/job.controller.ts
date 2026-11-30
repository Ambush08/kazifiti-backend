import { Request, Response } from "express";
import * as jobServices from "../../services/job/jobl.services.js";
import { RequestEmployer } from "../../middlewares/employerAuth.js";
import { AppError } from "../../errors/AppError.js";

//Create job
export const createJob = async (req: RequestEmployer, res: Response) => {
  const companyId = req.companyId;

  if (!companyId) throw new AppError(401, "Unauthorized");
  try {
    const {
      title,
      description,
      jobType,
      location,
      salaryMin,
      salaryMax,
      status,
      approvalStatus,
      experienceLevel,
      categoryId,
      skills,
      responsibilities,
      workplace,
    } = req.body;

    const data = {
      title,
      description,
      jobType,
      location,
      salaryMin,
      salaryMax,
      status,
      approvalStatus,
      experienceLevel,
      categoryId,
      skills,
      responsibilities,
      workplace,
      companyId,
    };

    const job = await jobServices.createJobService(data);

    req.log.info({ reason: "job_created" }, "Job created successfully");

    return res.status(201).json({
      message: "Job created suuccessfully",
      job,
    });
  } catch (error) {
    req.log.error({ err: error }, "Failed to create job");
    
    throw new AppError(500, "Internal server error");
  }
};
