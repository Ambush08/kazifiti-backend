import db from "../../db/index.js";
import {
  savedJobs,
  type SavedJob,
  type NewSavedJob,
} from "../../db/schema/savedJobs.schema.js";
import { eq, and, exists, sql, desc } from "drizzle-orm";
import { jobs } from "../../db/schema/jobs.schema.js";
import { AppError } from "../../errors/AppError.js";

//Save a job service
export const saveJobService = async (userId: string, jobId: string) => {
  const [savedJob] = await db
    .insert(savedJobs)
    .values({
      userId,
      jobId,
    })
    .onConflictDoNothing({ target: [savedJobs.userId, savedJobs.jobId] })
    .returning({
      id: savedJobs.id,
      userId: savedJobs.userId,
      jobId: savedJobs.jobId,
      createdAt: savedJobs.createdAt,
    });

  return savedJob;
};

//Get saved jobs
export const getSavedJobsService = async (userId: string) => {
  return db.query.savedJobs.findMany({
    where: and(
      eq(savedJobs.userId, userId),
      exists(
        db
          .select({ one: sql`1` })
          .from(jobs)
          .where(
            and(
              eq(jobs.id, savedJobs.jobId),
              eq(jobs.approvalStatus, "Approved"),
            ),
          ),
      ),
    ),
    orderBy: desc(savedJobs.createdAt),
    with: {
      job: {
        columns: {
          id: true,
          title: true,
          salaryMax: true,
          salaryMin: true,
          jobType: true,
          experienceLevel: true,
          location: true,
          workplace: true,
          status: true,
        },
        with: {
          company: {
            columns: { id: true, name: true, logo: true, industry: true },
          },
        },
      },
    },
  });
};

//Get saved job
export const getSavedJobService = async (userId: string, jobId: string) => {
  const savedJob = await db.query.savedJobs.findFirst({
    where: and(
      eq(savedJobs.userId, userId),
      eq(savedJobs.jobId, jobId),
      exists(
        db
          .select({ one: sql`1` })
          .from(jobs)
          .where(
            and(
              eq(jobs.id, savedJobs.jobId),
              eq(jobs.approvalStatus, "Approved"),
            ),
          ),
      ),
    ),
    with: {
      job: {
        columns: {
          id: true,
          title: true,
          salaryMax: true,
          salaryMin: true,
          jobType: true,
          experienceLevel: true,
          location: true,
          workplace: true,
          status: true,
          description: true,
          skills: true,
          responsibilities: true,
        },
        with: {
          company: {
            columns: {
              id: true,
              name: true,
              industry: true,
              logo: true,
              websiteUrl: true,
            },
          },
        },
      },
    },
  });

  if (!savedJob) throw new AppError(404, "Job not found");

  return savedJob;
};

//Delete saved job
export const deleteSavedJobService = async (userId: string, jobId: string) => {
  const [savedJob] = await db
    .delete(savedJobs)
    .where(and(eq(savedJobs.userId, userId), eq(savedJobs.jobId, jobId)))
    .returning({
      id: savedJobs.id,
    });

  if (!savedJob) throw new AppError(404, "Job not found");

  return savedJob;
};
