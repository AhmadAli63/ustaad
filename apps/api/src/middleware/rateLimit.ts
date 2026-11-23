import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const skip = () => env.NODE_ENV === 'test';
const handler = (_req: unknown, res: { status: (n: number) => { json: (b: unknown) => void } }) =>
  res.status(429).json({ error: { code: 'rate_limited', message: 'Too many requests, please slow down.' } });

export const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 30, skip, handler });
export const aiLimiter = rateLimit({ windowMs: 60_000, limit: 20, skip, handler });
export const generalLimiter = rateLimit({ windowMs: 60_000, limit: 300, skip, handler });
