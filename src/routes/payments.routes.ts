import { Router } from "express";
import { handleMpesaCallback, initLipaNaMpesa, mpesaQueryHandler } from "../controllers/payments/payments.controller.js";
import { authenticate } from "../middlewares/authenticate.js";
import getAccessToken from "../middlewares/accessToken.js";
import validate from "../middlewares/validate.js";
import paymentSchema from "../validators/payments/paymentSchema.js";



const router = Router();


//Initialize stk push route
router.post('/lipa-na-mpesa', authenticate, getAccessToken, validate(paymentSchema), initLipaNaMpesa);


//Mpesa query handler
router.get('/:paymentId/status', authenticate, getAccessToken, mpesaQueryHandler);



//Mpesa callback handler
router.post('/callback', handleMpesaCallback);



export default router;