import { Response } from 'express';
import { RequestAuth } from '../../middlewares/authenticate.js';
import * as savedJobsServices from '../../services/savedJobs/savedJobs.services.js';
import { AppError } from '../../errors/AppError.js';
import { z } from 'zod';



const jobIdParams = z.object({
  jobId: z.guid({ message: "Invalid job id" }),
});



//Save job 
export const saveJob = async (req: RequestAuth, res: Response) => {
    try {
        const userId = req.user?.userId as string;

        if(!userId) throw new AppError(401, 'Unauthorized');

        const result = jobIdParams.safeParse(req.params);

        if(!result.success) throw new AppError(400, 'Invalid job id');

        const jobId = result.data.jobId;

        if(!jobId) throw new AppError(400, 'Missing job id');

        const savedJob = await savedJobsServices.saveJobService(userId, jobId);

        req.log.info({ reason: 'saved_job'});

        res.status(201).json({
            message: "saved job successfully",
            savedJob
        })

    } catch (error) {
        req.log.error({ err: error}, 'Failed to save job');

        throw new AppError(500, 'Internals server error')
    }
}


//Get saved jobs list
export const getSavedJobs = async(req: RequestAuth, res: Response) => {
    try {
        const userId = req.user?.userId as string;

        if(!userId) throw new AppError(401, 'Unauthorized');

        const savedJobs = await savedJobsServices.getSavedJobsService(userId);

        req.log.info({ reason: 'get_saved_jobs'});

        res.status(200).json({
            savedJobs
        });

    } catch (error) {
        if(error instanceof AppError) throw error;

        req.log.error({ err: error}, 'Failed to get jobs');

        throw new AppError(500, 'Internal server error');
    }
}


//Get saved job
export const getSavedJob = async (req: RequestAuth, res: Response) => {
    try {
        const userId = req.user?.userId as string;

        const result = jobIdParams.safeParse(req.params);

        if(!result.success) throw new AppError(400, 'Invalid job id');

        const jobId = result.data.jobId;

        if(!userId) throw new AppError(401, 'Unauthorized');

        if(!jobId) throw new AppError(400, 'Missing job id');

        const savedJob = await savedJobsServices.getSavedJobService(userId, jobId);

        if(!savedJob) throw new AppError(404, 'Job not found');

        req.log.info({ reason: 'fetch_job_by_id'});

        res.status(200).json({
            savedJob
        });

    } catch (error) {
        if(error instanceof AppError) throw error;

        req.log.error({ err: error}, 'Failed to get job');

        throw new AppError(500, 'Internal server error');
    }
}


//Delete saved job
export const deleteSavedJob = async( req: RequestAuth, res: Response) => {
    try{
        const userId = req.user?.userId as string;

        const result = jobIdParams.safeParse(req.params);

        if(!result.success) throw new AppError(400, 'Invalid job id');

        const jobId = result.data.jobId;

        if(!userId) throw new AppError(401, 'Unauthorized');

        if(!jobId) throw new AppError(400, 'Missing job id');       

        const savedJob = await savedJobsServices.deleteSavedJobService(userId, jobId);

        req.log.info({ reason: 'delete_saved_job'});    

        return res.status(200).json({
            message: 'Job deleted successfully',
            savedJob
        });
    }catch (error) {
        if(error instanceof AppError) throw error; 
        
        req.log.error({ err: error}, 'Failed to delete job');

        throw new AppError(500, 'Internal server error');
    }
}