import db from "../../db/index.js";
import { applicationStatus } from "../../db/schema/enums.js";
import { users } from "../../db/schema/users.schema.js";
import { jobs } from "../../db/schema/jobs.schema.js";
import {
  applications,
  type Application,
  type NewApplication,
} from "../../db/schema/jobApplication.schema.js";
import { AppError } from "../../errors/AppError.js";
import { eq, and, count, inArray, desc } from "drizzle-orm";

type ApplicationData = Pick<
  NewApplication,
  "resumeUrl" | "resumePublicId" | "coverLetterUrl" | "coverLetterPublicId"
>;

type Status = (typeof applicationStatus.enumValues)[number];

type UpdateApplicationData = Pick<Application, "status">;

//Create new application service
export const createApplicationService = async (
  userId: string,
  jobId: string,
  data: ApplicationData,
) => {
  const [application] = await db
    .insert(applications)
    .values({
      applicantId: userId,
      jobId: jobId,
      resumeUrl: data.resumeUrl,
      resumePublicId: data.resumePublicId,
      coverLetterUrl: data.coverLetterUrl,
      coverLetterPublicId: data.coverLetterPublicId,
    })
    .onConflictDoNothing({ target: [applications.applicantId, applications.jobId] })
    .returning({
      id: applications.id,
      applicantId: applications.applicantId,
      jobId: applications.jobId,
    });

  return application;
};

//Get user applications service
export const getUserApplicationsService = async (userId: string) => {
  const userApplications = await db.query.applications.findMany({
    where: eq(applications.applicantId, userId),
    with: {
      job: {
        columns: {
          id: true,
          title: true,
          jobType: true,
          location: true,
        },
        with: {
          company: {
            columns: {
              id: true,
              name: true,
              logo: true,
            },
          },
        },
      },
    },
  });

  return userApplications;
};

//Get application by id service
export const getApplicationByIdService = async (applicationId: string, applicantId: string) => {
  const application = await db.query.applications.findFirst({
    where: eq(applications.id, applicationId),
    with: {
      job: {
        columns: { id: true, title: true, jobType: true, location: true },
        with: {
          company: {
            columns: { id: true, name: true, logo: true },
          },
        },
      },
    },
  });

  if (!application) {
    throw new AppError(404, "Application not found");
  }
  return application;
};

//Get application by user id & job id service
export const getUserApplicationService = async (
  applicantId: string,
  jobId: string,
) => {
  const userApplication = await db.query.applications.findFirst({
    where: and(
      eq(applications.jobId, jobId),
      eq(applications.applicantId, applicantId),
    ),
    with: {
      job: {
        columns: { id: true, title: true, jobType: true, location: true },
        with: {
          company: {
            columns: { id: true, name: true, logo: true },
          },
        },
      },
    },
  });

  return userApplication;
};

//Employer applications service
export const getEmployerApplicationsService = async (
  companyId: string,
  {
    page,
    limit,
    status,
    jobId,
  }: { page: number; limit: number; status?: Status; jobId?: string },
) => {
  const conditions = [eq(jobs.companyId, companyId)];

  if (jobId) conditions.push(eq(applications.jobId, jobId));

  if (status) conditions.push(eq(applications.status, status));

  const where = and(...conditions);

  const [rows, [{ totalApplications }]] = await Promise.all([
    db
      .select({
        id: applications.id,
        status: applications.status,
        createdAt: applications.createdAt,
        resumeUrl: applications.resumeUrl,
        resumePublicId: applications.resumePublicId,
        coverLetterUrl: applications.coverLetterUrl,
        coverLetterPublicId: applications.coverLetterPublicId,
        applicant: {
          id: users.id,
          firstName: users.firstName,
          lastName: users.lastName,
          email: users.email,
        },
        job: { id: jobs.id, title: jobs.title },
      })
      .from(applications)
      .innerJoin(jobs, eq(applications.jobId, jobs.id))
      .innerJoin(users, eq(applications.applicantId, users.id))
      .where(where)
      .orderBy(desc(applications.createdAt), desc(applications.id))
      .limit(limit)
      .offset((page - 1) * limit),

    db
      .select({ totalApplications: count() })
      .from(applications)
      .innerJoin(jobs, eq(applications.jobId, jobs.id))
      .where(where),
  ]);

  return {
    application: rows,
    totalApplications,
    page,
    limit,
    totalPages: Math.ceil(totalApplications / limit),
  };
};

//Update application service
export const updateApplicationService = async (
  applicationId: string,
  employerId: string,
  data: UpdateApplicationData,
) => {
  const [updatedApplication] = await db
    .update(applications)
    .set({
      status: data.status,
      reviewedAt: new Date(),
    })
    .where(
      and(
        eq(applications.id, applicationId),
        inArray(
          applications.jobId,
          db
            .select({ id: jobs.id })
            .from(jobs)
            .where(eq(jobs.companyId, employerId)),
        ),
      ),
    )
    .returning();

  if (!updatedApplication) throw new AppError(404, "Application not found");

  return updatedApplication;
};

//Delete application service REVIEW: Should we delete the application or just mark it as deleted?
export const deleteApplicationService = async (applicationId: string) => {
  const [deletedApplication] = await db
    .delete(applications)
    .where(eq(applications.id, applicationId))
    .returning();

  if (!deletedApplication) throw new AppError(404, "Application not found");

  return deletedApplication;
};
