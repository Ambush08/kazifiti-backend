import { Request, Response } from "express";
import { RequestAuth } from "../../middlewares/authenticate.js";
import * as planServices from "../../services/plans/plans.service.js";
import { AppError } from "../../errors/AppError.js";
import { z } from "zod";

const planIdParams = z.object({
  planId: z.uuid({ message: "Invalid plan id" }),
});

//Create plan
export const createPlan = async (req: RequestAuth, res: Response) => {
  try {
    const { name, features, price, durationDays, sortOrder } = req.body;

    const userId = req.user?.userId;

    if (!userId) throw new AppError(401, "Unauthorized");

    const data = {
      name,
      features,
      price,
      durationDays,
      sortOrder,
    };

    const plan = await planServices.createPlansService(data);

    req.log.info({ reason: "plan_created" }, "Plan created successfully");

    res.status(201).json({
      message: "Plan created successfully",
      plan,
    });
  } catch (error) {
    if (error instanceof AppError) throw error;

    req.log.error({ err: error }, "Failed to create plan");

    throw new AppError(500, "Internals erver eeror");
  }
};

//Get all plans
export const getPlans = async (req: Request, res: Response) => {
  try {
    const plans = await planServices.getPlansService();

    req.log.info({ reason: "fetch_plans" });

    return res.status(200).json({
      plans,
    });
  } catch (error) {
    if (error instanceof AppError) throw error;

    req.log.error({ err: error }, "Failed to get plans");

    throw new AppError(500, "Internals erver error");
  }
};

//Get plas by id
export const getPlanById = async (req: RequestAuth, res: Response) => {
  try {
    const userId = req.user?.userId;

    if (!userId) throw new AppError(401, "Unauthorized");

    const result = planIdParams.safeParse(req.params);

    if (!result.success) throw new AppError(400, "Invalid plan id");

    const plan = await planServices.getPlanByIdService(result.data.planId);

    if (!plan) throw new AppError(404, "Plan not found");

    req.log.info({ userId, planId: result.data.planId }, "Plan fetched");

    return res.status(200).json({
      plan,
    });
  } catch (error) {
    if (error instanceof AppError) throw error;

    req.log.error({ err: error }, "Failed to get plan");

    throw new AppError(500, "Internal server error");
  }
};

//Update plan
export const updatePlan = async (req: RequestAuth, res: Response) => {
  try {
    const userId = req.user?.userId;

    if (!userId) throw new AppError(401, "Unauthorized");

    const result = planIdParams.safeParse(req.params);

    if (!result.success) throw new AppError(400, "Invalid plan id");

    const { name, features, price, sortOrder, durationDays, isValid } =
      req.body;

    const data = {
      name,
      features,
      price,
      sortOrder,
      durationDays,
      isValid,
    };

    const plan = await planServices.updatePlanService(result.data.planId, data);

    if(!plan) throw new AppError(404, 'Plan not found');

    req.log.info({ reason: 'plan_updated'}, 'Plan updated successfully');

    return res.status(200).json({
        message: 'Plan updated successfully',
        plan
    });

  } catch (error) {
    if (error instanceof AppError) throw error;

    req.log.error({ err: error }, "Failed to update plan");

    throw new AppError(500, "Internal server error");
  }
};


//Delete oplan
export const deletePlan = async( req: RequestAuth, res: Response) => {
    try {
        const userId = req.user?.userId;

        if(!userId) throw new AppError(401, 'Unauthoprized');

        const result = planIdParams.safeParse(req.params);

        if(!result.success) throw new AppError(400, 'Invalid plan Id');

        const plan = await planServices.deletePlanService(result.data.planId);

        if(!plan) throw new AppError(404, 'Plan not found');

        req.log.info({ reason: 'delete_plan'}, 'Plan delete successfully');

        return res.status(200).json({
            message: "Plan deleted successfully",
            plan
        });
        
    } catch (error) {
        if(error instanceof AppError) throw error;

        req.log.error({ err: error}, 'Failed to delete plan');
        throw new AppError(500, 'Internal server error');
    }
} 