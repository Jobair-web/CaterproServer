import type { NextFunction, Request, Response } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import mongoose from "mongoose";
import { env } from "../config/env";
import { User, type IUser } from "../models/User";
import { forbidden, unauthorized } from "../utils/errors";
import type { Role } from "../utils/bookingRules";

// Cached remote JWKS (BetterAuth serves it from the Next.js client).
let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
function getJwks() {
  if (!jwks) jwks = createRemoteJWKSet(new URL(env.jwksUrl));
  return jwks;
}

async function loadUserById(id: string): Promise<IUser | null> {
  if (mongoose.isValidObjectId(id)) {
    const byId = await User.findById(id);
    if (byId) return byId;
  }
  // Fallback for non-ObjectId ids.
  return User.findOne({ _id: id as unknown as mongoose.Types.ObjectId }).catch(() => null);
}

/**
 * Resolve the request's user, or null. Role is ALWAYS taken from the DB
 * record — JWT claims are only used to identify the user (sub).
 */
async function resolveUser(req: Request): Promise<IUser | null> {
  // Local-dev convenience ONLY (env-gated, hard-off in production).
  if (env.allowDevAuth) {
    const devEmail = req.header("x-dev-user-email");
    if (devEmail) {
      return User.findOne({ email: devEmail.toLowerCase() });
    }
  }

  const header = req.header("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;

  const { payload } = await jwtVerify(token, getJwks(), {
    issuer: env.jwtIssuer,
    audience: env.jwtAudience,
  });
  if (!payload.sub) return null;
  return loadUserById(payload.sub);
}

export async function verifyAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const user = await resolveUser(req);
    if (!user) return next(unauthorized("Invalid or expired session. Please sign in again."));
    if (!user.isActive) return next(unauthorized("Your account has been deactivated."));
    req.user = user;
    next();
  } catch {
    next(unauthorized("Invalid or expired session. Please sign in again."));
  }
}

/** Attach req.user when a valid token is present; never reject. */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const user = await resolveUser(req);
    if (user && user.isActive) req.user = user;
  } catch {
    /* ignore — treat as anonymous */
  }
  next();
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };
}
