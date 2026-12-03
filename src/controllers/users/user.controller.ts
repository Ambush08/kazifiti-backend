import * as userServices from "../../services/user/users.services.js";
import { Request, Response } from "express";
import hashPassword from "../../utils/hashPassword.js";
import sendEmail from "../../utils/sendEmail.js";
import { verifyEmail, verifyEmailToken } from "../../utils/verifyEmail.js";
import db from "../../db/index.js";
import { users, User } from "../../db/schema/users.schema.js";
import { eq } from "drizzle-orm";
import bcrypt from "bcrypt";
import generateRefreshToken from "../../utils/refreshToken.js";
import generateAccessToken from "../../utils/accessToken.js";
import env from "../../env.js";
import jwt from "jsonwebtoken";
import { NotFoundError } from "../../services/user/users.services.js";
import {
  REFRESH_COOKIE,
  REFRESH_MAX_AGE,
  refreshCookieOptions,
} from "../../utils/cookieOptions.js";
import crypto from "crypto";



export const DUMMY_HASH = bcrypt.hashSync(crypto.randomUUID(), 10);
const RESET_TTL_MS = 15 * 60 * 1000;


const GENERIC_MESSAGE =
  "If an account with that email exists, a password reset link has been sent.";


export const getAppUrl = () => {
  if (!env.appUrl) {
    throw new Error("Missing APP URI");
  }

  return env.appUrl as string;
};

//Register new user
export const registerUser = async (req: Request, res: Response) => {
  try {
    const { email, firstName, lastName, password } = req.body;

    //Check if user exists
    const existingUser = await userServices.findUserByEmail(email);

    if (existingUser) {
      return res.status(409).json({
        message: "Account with email already exists. Use a different email",
      });
    }

    const passwordHash = await hashPassword(password);

    const user = await db.transaction(async (tx) => {
      const [newUser] = await tx
        .insert(users)
        .values({ email, firstName, lastName, passwordHash })
        .returning({
          id: users.id,
          email: users.email,
          firstName: users.firstName,
          lastName: users.lastName,
          role: users.role,
          isVerified: users.emailVerified,
          createdAt: users.createdAt,
        });

      const token = verifyEmailToken(newUser.id);
      const verifyEmailUrl = `${getAppUrl()}/api/v1/user/auth/verify-email?token=${token}`;

      // Send email to newly created user
      await sendEmail(
        newUser.email,
        "Verify your email",
        `<a href="${verifyEmailUrl}">${verifyEmailUrl}</a>`,
      );

      return newUser;
    });

    return res.status(201).json({
      message:
        "User created successfully. Check your email to verify your account.",
      user,
    });
  } catch (error: any) {
    const code = error?.code ?? error?.cause?.code;
    if (code === "23505") {
      return res.status(409).json({
        message: "Account with email already exists. Use a different email",
      });
    }

    req.log.error({ err: error }, "User registration failed");
    res.status(500).json({
      message: "Internal server error",
    });
  }
};

//Verify email handler
export const verifyEmailHandler = async (req: Request, res: Response) => {
  try {
    const token = req.query.token as string;

    if (!token) {
      return res.status(400).json({
        message: "Missing email verification token",
      });
    }

    const decoded = verifyEmail(token) as { userId: string };

    const user = await userServices.getUserQuery(decoded.userId);

    if (!user) {
      return res.status(404).json({
        message: "Invalid or expired link",
      });
    }

    if (user.emailVerified) {
      return res.status(200).json({
        message: "Email already verified. Proceed to login",
      });
    }

    await db
      .update(users)
      .set({ emailVerified: true })
      .where(eq(users.id, decoded.userId));

    return res.status(200).json({
      message: "Email verified successfully",
    });
  } catch (error) {
    req.log.error({ err: error }, "Email verification failed");
    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

//Login user
export const LoginUser = async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    const reject = (reason: string) => {
      req.log.warn({ reason }, "Login rejected");
      return res.status(401).json({ message: "Invalid email or password" });
    };

    const user = await userServices.findUserByEmail(email);

    if (!user) {
      await bcrypt.compare(password, DUMMY_HASH);
      req.log.warn({ reason: "user_not_found" }, "Login rejected");
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const isMatch = await bcrypt.compare(
      password,
      user.passwordHash ?? DUMMY_HASH,
    );

    if (!user) return reject("user_not_found");
    if (!user.passwordHash) return reject("no_password_set");
    if (!isMatch) return reject("bad_password");

    if (!isMatch) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    if (!user.emailVerified) {
      req.log.warn({ reason: "email_unverified" }, "login rejected");
      return res.status(401).json({
        message: "Verify your email first",
      });
    }

    const refreshToken = generateRefreshToken(
      user.id,
      user.role,
      user.tokenVersion,
    );

    const isProd = env.nodeEnv === "production";

    const accessToken = generateAccessToken(
      user.id,
      user.role,
      user.tokenVersion,
    );

    res.cookie(REFRESH_COOKIE, refreshToken, {
      ...refreshCookieOptions,
      maxAge: REFRESH_MAX_AGE,
    });

    return res.status(200).json({
      message: "Login successful",
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        isEmailVerified: user.emailVerified,
        accountType: user.accountType,
        createdAt: user.createdAt,
      },
      accessToken,
    });
  } catch (error) {
    req.log.error({ err: error }, "Login failed");
    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

//Refresh token handler
export const refreshTokenHandler = async (req: Request, res: Response) => {
  try {
    const token = req.cookies.refreshToken;

    if (!token) {
      return res.status(400).json({
        message: "Missing token",
      });
    }

    const reject = (reason: string) => {
      req.log.warn({ reason }, "Refresh rejected");
      res.clearCookie(REFRESH_COOKIE, refreshCookieOptions);
      return res.status(401).json({ message: "Invalid or expired token" });
    };

    let decoded: {
      userId: string;
      role: "user" | "employer" | "admin";
      tokenVersion: number;
    };

    let user: Awaited<ReturnType<typeof userServices.getUserQuery>>;

    try {
      decoded = jwt.verify(token, env.jwtRefreshSecret, {
        algorithms: ["HS256"],
      }) as typeof decoded;
    } catch {
      return reject("invalid token");
    }

    try {
      user = await userServices.getUserQuery(decoded.userId);
    } catch (err) {
      if (err instanceof NotFoundError) return reject("user_not_found");
      throw err;
    }

    if (!user || decoded.tokenVersion !== user.tokenVersion) {
      res.clearCookie(REFRESH_COOKIE, refreshCookieOptions);

      return reject("token revoked");
    }

    const newRefreshToken = generateRefreshToken(
      user.id,
      user.role,
      user.tokenVersion,
    );

    const isProd = env.nodeEnv === "production";

    const newAccessToken = generateAccessToken(
      user.id,
      user.role,
      user.tokenVersion,
    );

    res.cookie(REFRESH_COOKIE, newRefreshToken, {
      ...refreshCookieOptions,
      maxAge: REFRESH_MAX_AGE,
    });

    return res.status(200).json({
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        role: user.role,
        isEmailVerified: user.emailVerified,
        accountType: user.accountType,
        createdAt: user.createdAt,
      },
      accessToken: newAccessToken,
    });
  } catch (error) {
    req.log.error({ err: error }, "Refresh token failed");

    return res.status(500).json({
      message: "Internal server error",
    });
  }
};

//Forgot password
export const forgotPassword = async (req: Request, res: Response) => {
  try {
    const { email } = req.body;

    const respond = (reason: string) => {
      req.log.warn({ reason }, "Forgot password request");
      return res.status(200).json({
        message: GENERIC_MESSAGE
      });
    };

    const user = await userServices.findUserByEmail(email);

    //Send response before generating token and sendin the email
    res.status(200).json({ message: GENERIC_MESSAGE });

    if(!user) return respond('user_not_found');

    const token = crypto.randomBytes(32).toString('hex');

    const tokenHash = crypto.createHash('SHA256').update(token).digest('hex');

    const link =  `${env.clientUrl}/reset-password?token=${token}`

    await db
      .update(users)
      .set({
        passwordResetToken: tokenHash,
        passwordResetExpires: new Date(Date.now() + RESET_TTL_MS),
      })
      .where(eq(users.email, email));

    await sendEmail(
      user.email,
      `Reset yor password pasword`,
      `
      <P>
        <a href='${link}'>Click the link to reset your password. ${link}</a>
      </P>
      <p>This link expires in 15 minutes. If you didn't request it, ignore this email.</p>
      `,
    ).catch((error) => {
      req.log.error({ err: error }, "Failed to send reset password email");
    });

  } catch (error) {
    req.log.error({ err: error }, "Logout failed");

    res.clearCookie(REFRESH_COOKIE, refreshCookieOptions);

    return res.status(500).json({
      message: "Internal server error",
    });
  }
}


//Reset passord
export const resetPasswordHandler = async(req: Request, res: Response) => {
  try {
    const { password, token} = req.body;

    const tokenHash = crypto.createHash('SHA256').update(token).digest('hex');

    //Reject early if token is not valid
    if(!await userServices.findValidToken(tokenHash)){
      req.log.warn({ reason: 'invalid_or_expired_toke'}, 'Password reset rejected');

      return res.status(400).json({
        message: 'Invalid or expired token'
      });
    }

    const passwordHash = await hashPassword(password);

    //Find user and update password, passwordResetToken and token version
    const user = await userServices.resetPasswordwithToken(tokenHash, passwordHash);


    if(!user){
      req.log.warn({ reason: 'Invalid_or_expired_token'}, 'Password reset rejected');

      return res.status(400).json({
        message: "Invalid or expired token"
      });
    }

    req.log.info({userId: user.id}, 'Reset password');

    //Clear cookies for user to login again
    res.clearCookie(REFRESH_COOKIE, refreshCookieOptions);

    return res.status(200).json({
      message: "Password reset successfull. You can now sign in."
    });

  } catch (error) {
    req.log.error({ err: error}, 'reset_password_failed');
    return res.status(500).json({
      message: "Internal server error"
    });
  }
}


//Logout user
export const logoutUser = async (req: Request, res: Response) => {
  try {
    const token = req.cookies[REFRESH_COOKIE];

    type RefreshPayload = {userId: string, tokenVersion: number}

    let decoded: RefreshPayload | null = null;

    if(token){
      try {
        decoded = jwt.verify(token, env.jwtRefreshSecret, {
          algorithms: ["HS256"]
        }) as RefreshPayload
      } catch (error) {
        req.log.info({ reason: 'invalid_toke'}, 'Logout with unverified token')
      }

      if(decoded){
        await userServices.revokeRefreshToken(decoded.userId, decoded.tokenVersion);
      }
    }

    res.clearCookie(REFRESH_COOKIE, refreshCookieOptions);

    res.status(200).json({
      message: 'Logged out'
    })
  } catch (error) {
    req.log.error({ err: error}, 'Logout failed');

    return res.status(500).json({
      message: 'Internal server error'
    })
  }
}
