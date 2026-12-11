import db from "../../db/index.js";
import { jobs, type Job, type NewJob } from "../../db/schema/jobs.schema.js";
import { eq, and, desc, count, gte, lte, or, ilike, asc, exists } from "drizzle-orm";
import { AppError } from "../../errors/AppError.js";
import { companies } from "../../db/schema/company.schema.js";




type UpdateJobFields = Pick< Job, 'categoryId' | 'description' | 'experienceLevel' | 'jobType' | 'location' | 'responsibilities' | 'salaryMax' | 'salaryMin' | 'skills' | 'status' | 'title' | 'workplace'>


type JobFilters = {
  categoryId?: string;
  salaryMin?: number;
  salaryMax?: number;
  experienceLevel?: "junior" | "mid" | "senior";
  workplace?: "on-site" | "remote" | "hybrid";
  jobType?: "contract" | "full-time" | "internship" | "part-time";
  search?: string;
  sortBy: "title" | 'createdAt';
  sortOrder: "asc" | "desc";
  status: "open" | "closed";
};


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
export const getJobsService = async ( page = 1, pageSize = 10, filters: JobFilters) => {
  const limit = Math.min(Math.max(pageSize, 1), 50);
  const offset = (Math.max(page, 1) - 1) * limit;

  const conditions = [eq(jobs.approvalStatus, "Approved"),]

  const sortColumn = filters.sortBy === 'title' ? jobs.title : jobs.createdAt;

  const sortDirection = filters.sortOrder === 'asc' ? [asc(sortColumn), asc(jobs.id)] : [desc(sortColumn), desc(jobs.id)];

  //Category
  if(filters.categoryId){
    conditions.push(eq(jobs.categoryId, filters.categoryId))
  }


  //Salary min
  if(filters.salaryMin !== undefined){
    conditions.push(gte(jobs.salaryMax, filters.salaryMin))
  }

  //Salary max
  if(filters.salaryMax !== undefined){
    conditions.push(lte(jobs.salaryMin, filters.salaryMax))
  }


  //Workplace
  if(filters.workplace){
    conditions.push(eq(jobs.workplace, filters.workplace as typeof jobs.workplace.enumValues[number]))
  }

  //Experience level
  if(filters.experienceLevel){
    conditions.push(eq(jobs.experienceLevel, filters.experienceLevel as typeof jobs.experienceLevel.enumValues[number]))
  }


  //Job type
  if(filters.jobType){
    conditions.push(eq(jobs.jobType, filters.jobType as typeof jobs.jobType.enumValues[number]))
  }


  //Status
  if(filters.status){
    conditions.push(eq(jobs.status, filters.status as typeof jobs.status.enumValues[number]))
  }


  //Search jobs by title, location and company name
  if(filters.search){
    const searchTerm = `%${filters.search.trim()}%`
    conditions.push(
        or(
            ilike(jobs.title, `%${filters.search}%`),
            ilike(jobs.location, `%${filters.search}%`),
            exists(
              db
              .select({ id: companies.id})
              .from(companies)
              .where(
                and(
                  eq(companies.id, jobs.companyId),
                  ilike(companies.name, searchTerm)
                )
              )
            )
        )!
    )
  }

  const validJobs = and(
    ...conditions
    //eq(jobs.status, "open"),
  );


  const [jobPosts, [{ total }]] = await Promise.all([
    db.query.jobs.findMany({
        where: validJobs,
        limit,
        offset,
        orderBy: sortDirection,
        columns: { description: false, skills: false, responsibilities: false},
        with: {
            company: {
                columns: { id: true, name: true, logo: true}
            },
            category: {
                columns: { id: true, name: true, slug: true}
            },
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
            },
            category: { 
                columns: { id: true, name: true, slug: true}
            },
            applications: true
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