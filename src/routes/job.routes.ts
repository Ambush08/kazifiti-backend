import Router from 'express';
import validate from '../middlewares/validate.js';
import { authenticate } from '../middlewares/authenticate.js';
import employerAuth from '../middlewares/employerAuth.js';
import { jobSchema } from '../validators/jobs/createJob.schema.js';
import { createJob } from '../controllers/jobs/job.controller.js';
import requireCompany from '../middlewares/requireCompany.js';


const router = Router();


//Create job route
router.post('/create', authenticate, employerAuth, requireCompany, validate(jobSchema), createJob);



export default router;