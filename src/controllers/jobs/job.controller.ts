import { Request, Response } from "express";
import * as jobServices from "../../services/job/job.services.js";
import { RequestEmployer } from "../../middlewares/employerAuth.js";
import { AppError } from "../../errors/AppError.js";
import { getCategoryService } from "../../services/categories/category.services.js";
import { jobListQuerySchema } from "../../validators/jobs/createJob.schema.js";
import { RequestAuth } from "../../middlewares/authenticate.js";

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
      experienceLevel,
      categoryId,
      skills,
      responsibilities,
      workplace,
      companyId,
    };

    const category = await getCategoryService(categoryId);

    if (!category) throw new AppError(400, "Category does not exist");

    const job = await jobServices.createJobService(data);

    req.log.info({ reason: "job_created" }, "Job created successfully");

    return res.status(201).json({
      message: "Job created suuccessfully",
      job,
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    req.log.error(
      { err: error, cause: error instanceof Error ? error.cause : undefined },
      "Failed to create job",
    );

    throw new AppError(500, "Internal server error");
  }
};

//Get jobs
export const getJobs = async (req: Request, res: Response) => {
  try {
    const result = jobListQuerySchema.safeParse(req.query);

    if (!result.success) {
      return res.status(400).json({
        message: "Invalid data",
        error: result.error.flatten(),
      });
    }

    const {
      page,
      pageSize,
      categoryId,
      search,
      salaryMax,
      salaryMin,
      workplace,
      jobType,
      experienceLevel,
      sortBy,
      sortOrder,
      status,
      approvalStatus
    } = result.data;

    const filters = {
      categoryId,
      search,
      salaryMax,
      salaryMin,
      workplace,
      jobType,
      experienceLevel,
      sortBy,
      sortOrder, 
      status,
      approvalStatus
    };
    const data = await jobServices.getJobsService(page, pageSize, filters);

    req.log.info({ reason: "fetch_jobs" });

    res.status(200).json({
      data,
    });
  } catch (error) {
    req.log.error({ err: error }, "Error fetching jobs");

    throw new AppError(500, "Internal server error");
  }
};

//Get single job post
export const getJobPost = async (req: RequestAuth, res: Response) => {
  try {
    const id = req.params.id as string;

    if (!id) throw new AppError(400, "Missing job id");

    const job = await jobServices.getJobService(id);

    if (!job) throw new AppError(404, "Invalid job id");

    req.log.info({ reason: "fetch_job_by_id" });

    res.status(200).json({
      job,
    });
  } catch (error) {
    if (error instanceof AppError) throw error;

    req.log.error({ err: error }, "Failed to get job post");

    throw new AppError(500, "Internal server error");
  }
};

//Update job post
export const updateJob = async (req: RequestEmployer, res: Response) => {
  try {
    const id = req.params.id as string;

    const companyId = req.companyId as string;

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
    };

    if (!id) throw new AppError(400, "Missing job id");

    const updatedJob = await jobServices.updateJobService(id, companyId, data);

    req.log.info({ reason: "job_updated" }, "Job updated successfully");

    return res.status(200).json({
      message: "Job updated successfully",
      job: updatedJob,
    });
  } catch (error) {
    if (error instanceof AppError) throw error;

    req.log.error({ err: error }, "Failed to update job post");

    throw new AppError(500, "Internal server error");
  }
};

//Delete job post
export const deleteJob = async (req: RequestEmployer, res: Response) => {
  try {
    const id = req.params.id as string;

    if (!id) throw new AppError(400, "Missing job id");

    const deletedJob = await jobServices.deleteJobServce(
      id,
      req.companyId as string,
    );

    req.log.info({ reason: "job_deleted" }, "Job deletd successfully");

    return res.status(200).json({
      message: "Job deleted successfully",
      job: deletedJob,
    });
  } catch (error) {
    if (error instanceof AppError) throw error;

    req.log.error({ err: error }, "Failed to delete job");

    throw new AppError(500, "Internal server error");
  }
};
