import { Router } from "express";
import { createPlan, deletePlan, getPlanById, getPlans, updatePlan } from "../controllers/plans/plans.controller.js";
import validate from "../middlewares/validate.js";
import { createPlanSchema, updatePlanSchema } from "../validators/plans/plans.schema.js";
import { authenticate } from "../middlewares/authenticate.js";
import { adminAuth } from "../middlewares/adminAuth.js";



const router = Router();


//Create plan route
router.post('/create', authenticate, adminAuth, validate(createPlanSchema), createPlan);


//Get plans route
router.get('/', getPlans);



//Get plan by id route
router.get('/plan/:planId', authenticate, getPlanById);


//Update plan route
router.patch('/update/:planId', authenticate, adminAuth, validate(updatePlanSchema), updatePlan);


//Delete plan by id route
router.delete('/delete/:planId', authenticate, adminAuth, deletePlan);


export default router;