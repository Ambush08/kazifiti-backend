import { Request, Response } from "express";
import * as jobServices from "../../services/job/jobl.services.js";
import { RequestEmployer } from "../../middlewares/employerAuth.js";
import { AppError } from "../../errors/AppError.js";
import { getCategoryService } from "../../services/categories/category.services.js";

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
      workPlace,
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
      workPlace,
      companyId,
    };

    const category = await getCategoryService(categoryId);

    if(!category) throw new AppError(400, 'Category does not exist');

    const job = await jobServices.createJobService(data);

    req.log.info({ reason: "job_created" }, "Job created successfully");

    return res.status(201).json({
      message: "Job created suuccessfully",
      job,
    });
  } catch (error) {

    if(error instanceof AppError) throw error;
    req.log.error(
    { err: error, cause: error instanceof Error ? error.cause : undefined },
    "Failed to create job",
  );

    throw new AppError(500, "Internal server error");
  }
};
