import Router from 'express';
import validate from '../middlewares/validate.js';
import { authenticate } from '../middlewares/authenticate.js';
import employerAuth from '../middlewares/employerAuth.js';
import { jobSchema, updateJobSchema } from '../validators/jobs/createJob.schema.js';
import { createJob, deleteJob, getJobPost, getJobs, updateJob } from '../controllers/jobs/job.controller.js';
import requireCompany from '../middlewares/requireCompany.js';


const router = Router();


//Create job route
router.post('/create', authenticate, employerAuth, requireCompany, validate(jobSchema), createJob);


//Get job posts route
router.get('/', getJobs);


//Get single job post route
router.get('/job/:id', authenticate, getJobPost);


//Update job route
router.patch('/update/:id', authenticate, employerAuth, validate(updateJobSchema), updateJob);



//Delete job post route
router.delete('/delete/:id', authenticate, employerAuth, deleteJob);

export default router;