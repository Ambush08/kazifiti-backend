import { plans, type Plan, type NewPlan } from "../../db/schema/plans.schema.js";
import { asc, eq } from "drizzle-orm";
import db from "../../db/index.js";
import { AppError } from "../../errors/AppError.js";



//Create plans service
export const createPlansService = async (data: NewPlan) => {
    const [plan] =  await db
    .insert(plans)
    .values(data)
    .onConflictDoNothing({ target: plans.name})
    .returning({
        id: plans.id,
        name: plans.name,
        features: plans.features,
        price: plans.price,
        duration: plans.durationDays
    });


    if(!plan) throw new AppError(409, "A plan with this name already exists");


    return plan;
}


//Get plans
export const getPlansService = async() => {
    return await db
    .select()
    .from(plans)
    .where(eq(plans.isActive, true))
    .orderBy(asc(plans.sortOrder), asc(plans.price))
}


//Get plan by id
export const getPlanByIdService = async (planId: string) => {
    const plan = await db
    .query
    .plans
    .findFirst({
        where: eq(plans?.id, planId)
    });


    if(!plan) throw new AppError(404, 'Plan not found');


    return plan;
}


//Update plan
export const updatePlanService = async (planId: string, data: Partial<Plan>) => {
    const [plan] = await db
    .update(plans)
    .set(data)
    .where(eq(plans.id, planId))
    .returning({
        id: plans.id,
        name: plans.name,
        features: plans.features,
        price: plans.price,
        duration: plans.durationDays
    });


    if(!plan) throw new AppError(404, 'Plan not found');


    return plan;
}



//Delete plan
export const deletePlanService = async (planId: string) => {
    const [plan] = await db
    .delete(plans)
    .where(eq(plans.id, planId))
    .returning({
        id: plans.id,
        name: plans.name,
        features: plans.features,
        price: plans.price,
        sortOrder: plans.sortOrder
    });

    if(!plan) throw new AppError(404, 'Plan not found');

    return plan;
}