import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { loginInput, signupInput, verifyInput } from '@ustaad/shared';
import { env } from '../config/env.js';
import {
  clearSessionCookie,
  emailDomainAllowed,
  hashCode,
  safeEqual,
  setSessionCookie,
  sixDigitCode,
} from '../lib/auth.js';
import { badRequest, conflict, forbidden, unauthorized } from '../lib/errors.js';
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
    emailDelivered: false,
    // Emails are printed to the API console (no email service); outside production the verify page prefills the code.
    ...(env.NODE_ENV !== 'production' ? { devCode: code } : {}),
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

