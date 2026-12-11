import { z } from "zod";
import { approvalStatus } from "../../db/schema/enums.js";

export const jsonArray = z.preprocess(
  (value) => {
    if (typeof value !== "string") return value;
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  },
  z
    .array(z.string().trim().min(1), {
      error: "Must be a JSON array of strings",
    })
    .min(1),
);

const PG_INT_MAX = 2_147_483_647;

const salary = z.coerce
  .number()
  .int({ message: "Salary must be a whole number" })
  .positive({ message: "Salary must be greater than 0" })
  .max(PG_INT_MAX, { message: `Salary must not exceed ${PG_INT_MAX}` });

const createJobSChema = z
  .object({
    title: z.string().trim().min(1, { message: "Job title is required" }),
    description: z
      .string()
      .trim()
      .min(1, { message: "Descrition is required" }),
    jobType: z.enum(["contract", "full-time", "internship", "part-time"]),
    location: z.string().trim().min(1, { message: "Location is required" }),
    salaryMin: salary,
    salaryMax: salary,
    status: z.enum(["open", "closed"]).optional(),
    experienceLevel: z.enum(["junior", "mid", "senior"]),
    categoryId: z.uuid(),
    skills: jsonArray,
    responsibilities: jsonArray,
    workplace: z.enum(["on-site", "remote", "hybrid"]),
  })
  .refine((data) => data.salaryMax >= data.salaryMin, {
    message: "SalaryMax must be greater or equal to salaryMin",
    path: ["salaryMax"],
  });

export const jobSchema = z.object({
  body: createJobSChema,
});

export const jobListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
  sortBy: z.enum(["createdAt", "title"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
  categoryId: z.uuid().optional(),
  salaryMin: salary.optional(),
  salaryMax: salary.optional(),
  workplace: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.enum(["on-site", "remote", "hybrid"]).optional(),
  ),
  experienceLevel: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.enum(["junior", "mid", "senior"]).optional(),
  ),
  jobType: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.enum(["contract", "full-time", "internship", "part-time"]).optional(),
  ),
  search: z.string().trim().optional(),
  status: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.enum(["open", "closed"]).default('open'),
  ),
  approvalStatus: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.enum(["Pending", "Approved", "Rejected"]).default('Approved')
  ),
});

const updateJob = z
  .object({
    title: z.string().trim().min(1, { message: "Job title is required" }),
    description: z
      .string()
      .trim()
      .min(1, { message: "Descrition is required" }),
    jobType: z.enum(["contract", "full-time", "internship", "part-time"]),
    location: z.string().trim().min(1, { message: "Location is required" }),
    salaryMin: salary,
    salaryMax: salary,
    status: z.enum(["open", "closed"]).optional(),
    experienceLevel: z.enum(["junior", "mid", "senior"]),
    categoryId: z.uuid(),
    skills: jsonArray,
    responsibilities: jsonArray,
    workplace: z.enum(["on-site", "remote", "hybrid"]),
  })
  .refine((data) => data.salaryMax >= data.salaryMin, {
    message: "SalaryMax must be greater or equal to salaryMin",
    path: ["salaryMax"],
  });

export const updateJobSchema = z.object({
  body: updateJob,
});
