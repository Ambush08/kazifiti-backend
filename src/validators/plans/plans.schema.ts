import { z } from 'zod';
import { jsonArray } from '../jobs/createJob.schema.js';


const createPlan = z.object({
    name: z.string().trim().min(1, {message: 'Name is requires'}),
    features: jsonArray,
    price: z.number().int().min(0, { message: 'Price is required'}),
    durationDays: z.number().int().min(1, { message: 'Duration is required'}),
    sortOrder: z.number().int().min(0, { message: 'Sort order is required'}),
})
.strict();



export const createPlanSchema = z.object({
    body: createPlan
});



export const updatePlan = z
  .object({
    name: z.string().trim().min(1),
    features: jsonArray,
    price: z.number().int().min(0),
    durationDays: z.number().int().min(1),
    isActive: z.boolean(),
    sortOrder: z.number().int(),
  })
  .partial()
  .strict();


export const updatePlanSchema = z.object({
    body: updatePlan
  });