import { Response, NextFunction } from "express";
import axios from "axios";
import env from "../env.js";
import { RequestAuth } from "./authenticate.js";
import { AppError } from "../errors/AppError.js";

const url = env.mpesaOAuthUrl;

const auth = Buffer.from(`${env.consumerKey}:${env.consumerSecret}`).toString(
  "base64",
);

export interface RequestPayment extends RequestAuth {
  accessToken?: string;
}

let cachedResponse: { token: string; expiresAt: number } | null = null;

const fetchToken = async (): Promise<string> => {
  const { data } = await axios.get(url, {
    headers: { Authorization: `Basic ${auth}` },
    timeout: 10_000,
  });

  if(!data.access_token) throw new Error('No access token in response')

  const ttlMs = Number(data.expires_in ?? 3599) * 1000;
  
  cachedResponse = { token: data.access_token, expiresAt: Date.now() + ttlMs - 60_000 };

  return cachedResponse.token;
};

const getAccessToken = async (
  req: RequestPayment,
  res: Response,
  next: NextFunction,
) => {
  try {
    req.accessToken =
      cachedResponse && Date.now() < cachedResponse.expiresAt
        ? cachedResponse.token
        : await fetchToken();

    next();
  } catch (error) {
    req.log.error({ err: error }, "Failed to get M-Pesa access token");
    next(new AppError(502, "Unable to reach payment provider"));
  }
};

export default getAccessToken;
