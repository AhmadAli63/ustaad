import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { CookieOptions, Response } from 'express';
import { env } from '../config/env.js';

export const COOKIE_NAME = 'ustaad_session';
const MAX_AGE_MS = 7 * 24 * 3600 * 1000;

export type SessionClaims = { sub: string; role: string };

export function signSession(userId: string, role: string): string {
  return jwt.sign({ role } satisfies Omit<SessionClaims, 'sub'>, env.JWT_SECRET, {
    subject: userId,
    expiresIn: '7d',
  });
}

export function verifySession(token: string): SessionClaims | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload;
    if (!payload.sub) return null;
    return { sub: payload.sub, role: String(payload.role ?? 'student') };
  } catch {
    return null;
  }
}

/** Cross-site cookies in production (web on Vercel, API on Render) need SameSite=None; Secure. */
export function cookieOptions(): CookieOptions {
  const prod = env.NODE_ENV === 'production';
  return { httpOnly: true, secure: prod, sameSite: prod ? 'none' : 'lax', maxAge: MAX_AGE_MS, path: '/' };
}

export function setSessionCookie(res: Response, userId: string, role: string) {
  res.cookie(COOKIE_NAME, signSession(userId, role), cookieOptions());
}

export function clearSessionCookie(res: Response) {
  const { maxAge: _m, ...opts } = cookieOptions();
  res.clearCookie(COOKIE_NAME, opts);
}

export function sixDigitCode(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

export function hashCode(code: string): string {
  return crypto.createHmac('sha256', env.JWT_SECRET).update(code).digest('hex');
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

export function emailDomainAllowed(email: string): boolean {
  const list = (env.ALLOWED_EMAIL_DOMAINS ?? '')
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  if (list.length === 0) return true;
  const domain = email.split('@')[1]?.toLowerCase() ?? '';
  return list.some((d) => domain === d || domain.endsWith(`.${d}`));
}

export { default as bcrypt } from 'bcryptjs';
