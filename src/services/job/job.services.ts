import db from "../../db/index.js";
import { jobs, type Job, type NewJob } from "../../db/schema/jobs.schema.js";
import { eq, and, desc, count } from "drizzle-orm";
import { AppError } from "../../errors/AppError.js";


type UpdateJobFields = Pick< Job, 'categoryId' | 'description' | 'experienceLevel' | 'jobType' | 'location' | 'responsibilities' | 'salaryMax' | 'salaryMin' | 'skills' | 'status' | 'title' | 'workplace'>

export const createJobService = async (data: NewJob) => {
  const [job] = await db.insert(jobs).values(data).returning({
    id: jobs.id,
    title: jobs.title,
    description: jobs.description,
    jobType: jobs.jobType,
    location: jobs.location,
    companyId: jobs.companyId,
    salaryMin: jobs.salaryMin,
    salaryMax: jobs.salaryMax,
    approvalStatus: jobs.approvalStatus,
    experienceLevel: jobs.experienceLevel,
    skills: jobs.skills,
    responsibilities: jobs.responsibilities,
    workPlace: jobs.workplace,
    createdAt: jobs.createdAt,
  });

  return job;
};

//Get job posts service
export const getJobsService = async ( page = 1, pageSize = 10) => {
  const limit = Math.min(Math.max(pageSize, 1), 50);
  const offset = (Math.max(page, 1) - 1) * limit;

  const validJobs = and(
    eq(jobs.approvalStatus, "Approved"),
    eq(jobs.status, "open"),
  );


  const [jobPosts, [{ total }]] = await Promise.all([
    db.query.jobs.findMany({
        where: validJobs,
        limit,
        offset,
        orderBy: [desc(jobs.createdAt), desc(jobs.id)],
        columns: { description: false, skills: false, responsibilities: false},
        with: {
            company: {
                columns: { id: true, name: true, logo: true}
            }
        }
    }),
    db.select({ total: count() }).from(jobs).where(validJobs),
  ]);

  return {
    jobPosts,
    pagination: {
        page: Math.max(page, 1),
        pageSize: limit,
        total,
        totalPages: Math.ceil(total / limit)
    }
  }
};


//Get single job post service
export const getJobService = async (id: string) => {
    const job = await db
    .query
    .jobs
    .findFirst({
        where: eq(jobs.id, id),
        with: {
            company: {
                columns: { id: true, name: true, logo:  true, websiteUrl: true}
            }
        }
    })
    

    if(!job) throw new AppError(404, 'Job not found');

    return job;
}


//Update job service
export const updateJobService = async (jobId: string, companyId: string, data: Partial<UpdateJobFields>) => {
    const [job] = await db
    .update(jobs)
    .set(data)
    .where(
        and(
            eq(jobs.id, jobId),
            eq(jobs.companyId, companyId)
        )
    )
    .returning({
        id: jobs.id
    })

    if(!job) throw new AppError(404, 'Job not found');

    return job;
}



//Delete job post service
export const deleteJobServce = async (jobId: string, companyId: string ) => {
    const [job] = await db
    .delete(jobs)
    .where(
        and(
            eq(jobs.id, jobId),
            eq(jobs.companyId, companyId)
        )
    )
    .returning({ id: jobs.id});

    if(!job) throw new AppError(404, 'Job not found');

    return job;
}