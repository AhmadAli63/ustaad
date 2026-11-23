import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router, type Response } from 'express';
import { loginInput, signupInput, verifyInput } from '@ustaad/shared';
import { configured, env } from '../config/env.js';
import {
  clearSessionCookie,
  emailDomainAllowed,
  hashCode,
  safeEqual,
  setSessionCookie,
  sixDigitCode,
} from '../lib/auth.js';
import { badRequest, conflict, forbidden, notConfigured, unauthorized } from '../lib/errors.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { body } from '../middleware/validate.js';
import { User, type UserDoc } from '../models/index.js';
import { sendEmail } from '../services/email.js';

export const authRouter = Router();
const CODE_TTL_MS = 15 * 60_000;

export function publicUser(u: UserDoc) {
  return {
    id: String(u._id),
    name: u.name,
    email: u.email,
    role: u.role,
    emailVerified: u.emailVerified,
    onboarded: u.onboarded ?? false,
    universityId: u.universityId ? String(u.universityId) : null,
    departmentId: u.departmentId ? String(u.departmentId) : null,
    degreeId: u.degreeId ? String(u.degreeId) : null,
    semester: u.semester ?? null,
    section: u.section ?? null,
    regNo: u.regNo ?? null,
    reputation: u.reputation ?? 0,
    profile: u.profile,
  };
}

async function issueCode(user: { _id: unknown; email: string; name: string }) {
  const code = sixDigitCode();
  await User.updateOne(
    { _id: user._id },
    { verifyCodeHash: hashCode(code), verifyCodeExpires: new Date(Date.now() + CODE_TTL_MS), verifyAttempts: 0 },
  );
  await sendEmail(
    user.email,
    'Your Ustaad verification code',
    `Assalam o Alaikum ${user.name},\n\nYour Ustaad verification code is ${code}. It expires in 15 minutes.\n`,
  );
  return code;
}

authRouter.post('/signup', authLimiter, async (req, res) => {
  const input = body(req, signupInput);
  if (!emailDomainAllowed(input.email)) {
    throw forbidden(`Please use your university email (${env.ALLOWED_EMAIL_DOMAINS})`);
  }
  const existing = await User.findOne({ email: input.email });
  if (existing?.emailVerified) throw conflict('An account with this email already exists. Please log in.');
  const passwordHash = await bcrypt.hash(input.password, 12);
  const user = existing
    ? await User.findByIdAndUpdate(existing._id, { name: input.name, passwordHash }, { returnDocument: 'after' })
    : await User.create({ name: input.name, email: input.email, passwordHash });
  const code = await issueCode(user!);
  res.status(201).json({
    ok: true,
    email: input.email,
    emailDelivered: configured().email,
    // Dev convenience only: lets the verify page prefill the code when no email provider is configured.
    ...(env.NODE_ENV !== 'production' && !configured().email ? { devCode: code } : {}),
  });
});

authRouter.post('/resend-code', authLimiter, async (req, res) => {
  const { email } = body(req, loginInput.pick({ email: true }));
  const user = await User.findOne({ email });
  if (user && !user.emailVerified) await issueCode(user);
  res.json({ ok: true });
});

authRouter.post('/verify', authLimiter, async (req, res) => {
  const { email, code } = body(req, verifyInput);
  const user = await User.findOne({ email });
  if (!user) throw badRequest('Invalid code');
  if (user.emailVerified) {
    setSessionCookie(res, String(user._id), user.role);
    res.json({ user: publicUser(user.toObject() as UserDoc) });
    return;
  }
  if ((user.verifyAttempts ?? 0) >= 5) throw forbidden('Too many attempts. Request a new code.');
  const valid =
    user.verifyCodeHash &&
    user.verifyCodeExpires &&
    user.verifyCodeExpires.getTime() > Date.now() &&
    safeEqual(user.verifyCodeHash, hashCode(code));
  if (!valid) {
    await User.updateOne({ _id: user._id }, { $inc: { verifyAttempts: 1 } });
    throw badRequest('Invalid or expired code', 'invalid_code');
  }
  user.emailVerified = true;
  user.verifyCodeHash = undefined;
  user.verifyCodeExpires = undefined;
  await user.save();
  setSessionCookie(res, String(user._id), user.role);
  res.json({ user: publicUser(user.toObject() as UserDoc) });
});

authRouter.post('/login', authLimiter, async (req, res) => {
  const { email, password } = body(req, loginInput);
  const user = await User.findOne({ email });
  if (!user?.passwordHash || !(await bcrypt.compare(password, user.passwordHash))) {
    throw unauthorized('Wrong email or password');
  }
  if (!user.emailVerified) {
    await issueCode(user);
    throw forbidden('Please verify your email. We sent you a new code.');
  }
  setSessionCookie(res, String(user._id), user.role);
  res.json({ user: publicUser(user.toObject() as UserDoc) });
});

authRouter.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

authRouter.get('/me', (req, res) => {
  if (!req.user) throw unauthorized();
  res.json({ user: publicUser(req.user) });
});

authRouter.get('/providers', (_req, res) => {
  res.json({ google: configured().googleOAuth, emailDelivery: configured().email });
});

// ---- Google OAuth (authorization-code flow, no extra deps)
const STATE_COOKIE = 'ustaad_oauth_state';
const redirectUri = () => `${env.API_URL}/api/auth/google/callback`;

authRouter.get('/google', (_req, res) => {
  if (!configured().googleOAuth) throw notConfigured('googleOAuth');
  const state = crypto.randomBytes(16).toString('hex');
  res.cookie(STATE_COOKIE, state, { httpOnly: true, maxAge: 10 * 60_000, sameSite: 'lax', secure: env.NODE_ENV === 'production' });
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  }).toString();
  res.redirect(url.toString());
});

function failRedirect(res: Response, reason: string) {
  res.redirect(`${env.WEB_URL}/login?error=${encodeURIComponent(reason)}`);
}

authRouter.get('/google/callback', async (req, res) => {
  if (!configured().googleOAuth) throw notConfigured('googleOAuth');
  const { code, state } = req.query as { code?: string; state?: string };
  const expected = req.cookies?.[STATE_COOKIE] as string | undefined;
  res.clearCookie(STATE_COOKIE);
  if (!code || !state || !expected || !safeEqual(state, expected)) return failRedirect(res, 'oauth_state');

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri(),
      grant_type: 'authorization_code',
    }),
  });
  if (!tokenRes.ok) return failRedirect(res, 'oauth_token');
  const { access_token } = (await tokenRes.json()) as { access_token: string };
  const infoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { authorization: `Bearer ${access_token}` },
  });
  const info = (await infoRes.json()) as { sub: string; email?: string; email_verified?: boolean; name?: string };
  if (!info.email || !info.email_verified) return failRedirect(res, 'oauth_email');
  const email = info.email.toLowerCase();
  if (!emailDomainAllowed(email)) return failRedirect(res, 'email_domain');

  const user =
    (await User.findOne({ $or: [{ googleId: info.sub }, { email }] })) ??
    (await User.create({ name: info.name ?? email.split('@')[0], email, googleId: info.sub, emailVerified: true }));
  if (!user.googleId || !user.emailVerified) {
    user.googleId = info.sub;
    user.emailVerified = true;
    await user.save();
  }
  setSessionCookie(res, String(user._id), user.role);
  res.redirect(`${env.WEB_URL}${user.onboarded ? '/dashboard' : '/onboarding'}`);
});
