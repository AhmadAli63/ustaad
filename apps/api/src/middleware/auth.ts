import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { Role } from '@ustaad/shared';
import { env } from '../config/env.js';
import { COOKIE_NAME, safeEqual, verifySession } from '../lib/auth.js';
import { forbidden, unauthorized } from '../lib/errors.js';
import { User, type UserDoc } from '../models/index.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: UserDoc;
    }
  }
}

/** Loads the session user if a valid cookie is present; never rejects. */
export const loadUser: RequestHandler = async (req, _res, next) => {
  const token = req.cookies?.[COOKIE_NAME] as string | undefined;
  const claims = token ? verifySession(token) : null;
  if (claims) {
    const user = await User.findById(claims.sub).lean<UserDoc>();
    if (user) req.user = user;
  }
  next();
};

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.user) return next(unauthorized());
  if (!req.user.emailVerified) return next(forbidden('Please verify your email first'));
  next();
};

const RANK: Record<Role, number> = { student: 0, teacher: 1, moderator: 2, admin: 3 };

/** Allows the listed roles; admin is always allowed. */
export function requireRole(...roles: Role[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    const role = req.user.role as Role;
    if (role === 'admin' || roles.includes(role)) return next();
    next(forbidden());
  };
}

export function isStaff(user: UserDoc | undefined): boolean {
  return !!user && RANK[user.role as Role] >= RANK.teacher;
}

export const requireInternalKey: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
  const key = req.header('x-internal-key') ?? '';
  if (!env.INTERNAL_API_KEY || !safeEqual(key, env.INTERNAL_API_KEY)) return next(unauthorized('Invalid internal key'));
  next();
};
