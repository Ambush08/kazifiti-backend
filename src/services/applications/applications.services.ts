import db from "../../db/index.js";
import {
  applications,
  type Application,
  type NewApplication,
} from "../../db/schema/jobApplication.schema.js";
import { AppError } from "../../errors/AppError.js";
import { eq, and } from "drizzle-orm";

type ApplicationData = Pick<
  NewApplication,
  "resumeUrl" | "resumePublicId" | "coverLetterUrl" | "coverLetterPublicId"
>;


type UpdateApplicationData = Pick<Application, "status">;

//Create new application service
export const createApplicationService = async (
  userid: string,
  jobId: string,
  data: ApplicationData,
) => {
  const [application] = await db
    .insert(applications)
    .values({
      applicantId: userid,
      jobId: jobId,
      resumeUrl: data.resumeUrl,
      resumePublicId: data.resumePublicId,
      coverLetterUrl: data.coverLetterUrl,
      coverLetterPublicId: data.coverLetterPublicId,
    })
    .onConflictDoNothing({
      target: [applications.applicantId, applications.jobId],
    })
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
export const getApplicationByIdService = async (applicationId: string) => {
  const application = await db.query.applications.findFirst({
    where: eq(applications.id, applicationId),
    with: {
      job: {
        columns: { id: true, title: true, jobType: true, location: true },
        with: {
            company: {
                columns: { id: true, name: true, logo: true}
            }
        }
      },
    },
  });

  if (!application) {
    throw new AppError(404, "Application not found");
  }
  return application;
};


//Get application by job id service
export const getApplicationsByJobIdService = async (jobId: string) => {
    const applicationsByJobId = await db
    .query
    .applications
    .findMany({
        where: eq(applications.jobId, jobId),
        with: {
            job: {
                columns: { id: true, title: true, jobType: true, location: true },
                with: {
                    company: {
                        columns: { id: true, name: true, logo: true}
                    }
                }
            }
        }
    });

    return applicationsByJobId;
}


//Update application service
export const updateApplicationService = async (applicationId: string,  data: UpdateApplicationData) => {
    const [updatedApplication] = await db
    .update(applications)
    .set({
        status: data.status
    })
    .where(
        eq(applications.id, applicationId),

    )
    .returning();

    if (!updatedApplication) throw new AppError(404, "Application not found");

  return updatedApplication;
}


//Delete application service
export const deleteApplicationService = async (applicationId: string) => {
    const [deletedApplication] = await db
    .delete(applications)
    .where(
        eq(applications.id, applicationId),
    )
    .returning();

    if (!deletedApplication) throw new AppError(404, "Application not found");

    return deletedApplication;
}