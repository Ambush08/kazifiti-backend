import { Response } from "express";
import { RequestAuth } from "../../middlewares/authenticate.js";
import { RequestEmployer } from "../../middlewares/employerAuth.js";
import * as applicationService from "../../services/applications/applications.services.js";
import * as jobServices from "../../services/job/job.services.js";
import { z } from "zod";
import { AppError } from "../../errors/AppError.js";
import uploadToCloudinary from "../../utils/uploadToCloudinary.js";
import cloudinary from "../../config/cloudinary.js";
import deleteFromLocal from "../../utils/deleteFromLocal.js";
import { getCompanyByOwnerIdQuery } from "../../services/company/company.services.js";
import { applicationStatus } from "../../db/schema/enums.js";

const jobIdParams = z.object({
  jobId: z.uuid({ message: "Invalid job id" }),
});

const applicationIdParams = z.object({
  applicationId: z.uuid({ message: "Invalid application id" }),
});

type Status = (typeof applicationStatus.enumValues)[number];

const VALID_STATUS: Status[] = [
  "submitted",
  "reviewed",
  "shortlisted",
  "interview",
  "rejected",
  "Hired",
];

//Create new application controller
export const createApplication = async (req: RequestAuth, res: Response) => {
  const files = req.files as
    | { resume?: Express.Multer.File[]; coverLetter?: Express.Multer.File[] }
    | undefined;

  const uploadedIds: string[] = [];
  try {
    const userId = req.user?.userId;

    const resume = files?.resume?.[0];
    const coverLetter = files?.coverLetter?.[0];

    if (!userId) throw new AppError(401, "Unauthorized");

    const result = jobIdParams.safeParse(req.params);

    if (!result.success) {
      throw new AppError(400, "Invalid job id");
    }

    const jobId = result.data.jobId;

    if (!resume) throw new AppError(400, "Resume is required");

    const job = await jobServices.getJobService(jobId);

    if (!job) throw new AppError(404, "Job not found");

    if (job.status !== "open" || job.approvalStatus !== "Approved")
      throw new AppError(400, "Job is not open for applications");

    const existingApplication =
      await applicationService.getUserApplicationService(userId, jobId);

    if (existingApplication) {
      req.log.warn({ existingApplication }, "duplicate: early check");
      throw new AppError(409, "You have already applied for this role");
    }

    const [resumeResult, coverResult] = await Promise.allSettled([
      uploadToCloudinary(resume.path, {
        folder: "applications/resumes",
        resource_type: "raw",
      }),
      coverLetter
        ? uploadToCloudinary(coverLetter.path, {
            folder: "applications/cover-letters",
            resource_type: "raw",
          })
        : undefined,
    ]);

    //Record successful uploads
    if (resumeResult.status === "fulfilled") {
      uploadedIds.push(resumeResult.value.publicId);
    }
    if (coverResult.status === "fulfilled" && coverResult.value) {
      uploadedIds.push(coverResult.value.publicId);
    }


    //Throw if either upload failed
    if (
      resumeResult.status === "rejected" ||
      coverResult.status === "rejected"
    ) {
      const reason =
        resumeResult.status === "rejected"
          ? resumeResult.reason
          : (coverResult as PromiseRejectedResult).reason;

      req.log.error({ err: reason }, "Cloudinary upload failed");
      throw new AppError(502, "File upload failed. Please try again.");
    }

    const data = {
      resumeUrl: resumeResult.value.url,
      resumePublicId: resumeResult.value.publicId,
      coverLetterUrl: coverResult?.value?.url,
      coverLetterPublicId: coverResult?.value?.publicId,
    };

    const application = await applicationService.createApplicationService(
      userId,
      jobId,
      data,
    );

    req.log.info(
      { reason: "application_submitted" },
      "Application submitted successfully",
    );

    return res.status(201).json({
      message: "Application submitted successfully",
      application,
    });
  } catch (error: any) {
    //Delete uploaded files if any error occurs
    if (uploadedIds.length > 0) {
      await Promise.all(
        uploadedIds.map(async (publicId) => {
          try {
            await cloudinary.uploader.destroy(publicId, {
              resource_type: "raw",
            });
          } catch (error) {
            req.log.error(
              { err: error, publicId },
              "Failed to delete uploaded file from cloudinary",
            );

            console.error(
              `Failed to delete uploaded file from cloudinary with publicId: ${publicId}`,
              error,
            );
          }
        }),
      );
    }

    req.log.error({ err: error }, "Failed to submit application");

    if (error instanceof AppError) throw error;

    if (error.code === 11000) {
      throw new AppError(409, "You have already applied for this role");
    }

    throw new AppError(500, "Internal server error");
  } finally {
    //Delete local files if any
    const localFiles = files ? Object.values(files).flat() : [];

    await Promise.all(
      localFiles.map(async (file) => {
        deleteFromLocal(file.path).catch((err) => {
          req.log.error(
            { err, filePath: file.path },
            "Failed to delete local file",
          );

          console.error(
            `Failed to delete local file at path: ${file.path}`,
            err,
          );
        });
      }),
    );
  }
};

//Get applications by user id
export const getUserApplications = async (req: RequestAuth, res: Response) => {
  try {
    const userId = req.user?.userId;

    if (!userId) throw new AppError(401, "Unauthorized");

    const userApplications =
      await applicationService.getUserApplicationsService(userId);

    req.log.info(
      { reason: "user_applications_fetched" },
      "User applications fetched successfully",
    );

    return res.status(200).json({
      applications: userApplications,
    });
  } catch (error) {
    req.log.error({ err: error }, "Failed to get user applications");
    if (error instanceof AppError) throw error;
    throw new AppError(500, "Internal server error");
  }
};

//Get application by id
export const getApplicationById = async (req: RequestAuth, res: Response) => {
  try {
    const userId = req.user?.userId;

    if (!userId) throw new AppError(401, "Unauthorized");

    const result = applicationIdParams.safeParse(req.params);

    if (!result.success) {
      throw new AppError(400, "Invalid application id");
    }

    const applicationId = result.data.applicationId;

    const application = await applicationService.getApplicationByIdService(
      applicationId,
      userId,
    );

    req.log.info(
      { reason: "application_fetched" },
      "Application fetched successfully",
    );

    return res.status(200).json({
      application,
    });
  } catch (error) {
    req.log.error({ err: error }, "Failed to get application by id");
    if (error instanceof AppError) throw error;
    throw new AppError(500, "Internal server error");
  }
};

//Get employer applications
export const getEmployerApplications = async (
  req: RequestEmployer,
  res: Response,
) => {
  try {
    const employerId = req.user?.userId;

    const { status, jobId } = req.query;

    const limit = Math.min(
      Math.max(parseInt(req.query.limit as string) || 10, 1),
      50,
    );

    const page = Math.max(Number(req.query.page) || 1, 1);

    if (!employerId) throw new AppError(401, "Unauthorized");

    const company = await getCompanyByOwnerIdQuery(employerId);

    if (!company) throw new AppError(404, "Company not found");

    const employerApplications =
      await applicationService.getEmployerApplicationsService(company.id, {
        page,
        limit,
        status: status as Status,
        jobId: jobId as string,
      });

    req.log.info(
      { reason: "employer_applications_fetched" },
      "Employer applications fetched successfully",
    );

    return res.status(200).json({
      applications: employerApplications,
    });
  } catch (error) {
    req.log.error({ err: error }, "Failed to get employer applications");
    if (error instanceof AppError) throw error;
    throw new AppError(500, "Internal server error");
  }
};

//Update application status
export const updateApplicationStatus = async (
  req: RequestEmployer,
  res: Response,
) => {
  try {
    const employerId = req.user?.userId;

    const result = applicationIdParams.safeParse(req.params);

    if (!result.success) throw new AppError(400, "Invalid application id");

    const applicationId = result.data.applicationId;

    const { status } = req.body as { status: Status };

    if (!VALID_STATUS.includes(status))
      throw new AppError(400, "Invalid status");

    if (!employerId) throw new AppError(401, "Unauthorized");

    const company = await getCompanyByOwnerIdQuery(employerId);

    if (!company) throw new AppError(404, "Company not found");

    const updatedApplication =
      await applicationService.updateApplicationService(
        applicationId,
        company.id,
        { status },
      );

    req.log.info(
      { reason: "application_status_updated" },
      "Application status updated successfully",
    );

    return res.status(200).json({
      message: "Application status updated successfully",
      application: updatedApplication,
    });
  } catch (error) {
    req.log.error({ err: error }, "Failed to update application status");
    if (error instanceof AppError) throw error;
    throw new AppError(500, "Internal server error");
  }
};
