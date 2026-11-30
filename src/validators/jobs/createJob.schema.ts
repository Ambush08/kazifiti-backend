import { z } from "zod";

const jsonArray = z.preprocess(
  (v) => {
    if (typeof v !== "string") return v;
    try {
      return JSON.parse(v);
    } catch {
      return v; // leave it as a string so the array check fails with a clear error
    }
  },
  z
    .array(z.string().trim().min(1), {
      error: "Must be a JSON array of strings",
    })
    .min(1),
);

const createJobSChema = z
  .object({
    title: z.string().trim().min(1, { message: "Job title is required" }),
    description: z
      .string()
      .trim()
      .min(1, { message: "Descrition is required" }),
    jobType: z.enum(["contract", "full-time", "internship", "part-time"]),
    location: z.string().trim().min(1, { message: "Location is required" }),
    salaryMin: z.coerce.number().positive(),
    salaryMax: z.coerce.number().positive(),
    status: z.enum(["open", "closed"]).optional(),
    experienceLevel: z.enum(["junior", "mid", "senior"]),
    categoryId: z.uuid(),
    skills: jsonArray,
    responsibilities: jsonArray,
    workPlace: z.enum(["on-site", "remote", "hybrid"]),
  })
  .refine((data) => data.salaryMax >= data.salaryMin, {
    message: "SalaryMax must be greater or equal to salaryMin",
    path: ["salaryMax"],
  });

export const jobSchema = z.object({
  body: createJobSChema,
});
