import Router from "express";
import * as applicationsController from "../controllers/applications/applications.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import requireUserRole from "../middlewares/requireUserRole.js";
import employerAuth from "../middlewares/employerAuth.js";
import { uploadDocs } from "../middlewares/multer.js";
import { requirePremium } from "../middlewares/requirePremium.js";



const router = Router();



//Create application route
router.post('/apply/:jobId', authenticate, requireUserRole, uploadDocs.fields([
    {name: 'resume', maxCount: 1},
    {name: 'coverLetter', maxCount: 1}
]), applicationsController.createApplication);



//Get user applications route
router.get('/my-applications', authenticate, requirePremium, requireUserRole, applicationsController.getUserApplications);



//Get employer applications route
router.get('/employer-applications', authenticate, employerAuth, applicationsController.getEmployerApplications);


//Get application by id route
router.get('/:applicationId', authenticate, requireUserRole, applicationsController.getApplicationById);



//Update application status route
router.patch('/update/:applicationId/status', authenticate, employerAuth, applicationsController.updateApplicationStatus);



export default router;