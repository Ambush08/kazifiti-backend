import { Router } from "express";
import userRouter from './users.routes.js';
import categoryRouter from './category.routes.js';
import jobRouter from './job.routes.js';
import savedJobsRouter from './saveJobs.routes.js';
import applicationsRouter from './applications.routes.js';
import plansRouter from './plans.routes.js';
import paymentsRouter from './payments.routes.js'


export const apiRouter = Router();

//User routes
apiRouter.use('/api/v1/user/auth', userRouter);

//category routes
apiRouter.use('/api/v1/categories', categoryRouter);


//Job routes
apiRouter.use('/api/v1/jobs', jobRouter);


//Saved jobs routes
apiRouter.use('/api/v1/saved-jobs', savedJobsRouter);


//Applications routes
apiRouter.use('/api/v1/applications', applicationsRouter);


//Plans routes
apiRouter.use('/api/v1/plans', plansRouter);


//Payment routes
apiRouter.use('/api/v1/payments', paymentsRouter);


export default apiRouter;