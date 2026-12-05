import { z } from 'zod';


const paymentsData = z.object({
  number: z.string().min(1).max(10),
  planId: z.uuid()
});



const paymentSchema = z.object({
    body: paymentsData
});


export default paymentSchema;