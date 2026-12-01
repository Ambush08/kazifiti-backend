import { Router } from "express";
import { saveJob, getSavedJobs, getSavedJob, deleteSavedJob } from "../controllers/savedJobs/savedJobs.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import requireUserRole from "../middlewares/requireUserRole.js";



const router = Router();

//Save job route
router.post("/save/:jobId", authenticate, requireUserRole, saveJob);


//Get saved jobs route
router.get("/", authenticate, requireUserRole, getSavedJobs);


//Get saved job by id route
router.get("/:jobId", authenticate, requireUserRole, getSavedJob);


//Delete saved job route
router.delete("/delete/:jobId", authenticate, requireUserRole, deleteSavedJob);


export default router;