import { Router, type Request } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import type { Types } from 'mongoose';
import { CONSENT_VERSION, objectId } from '@ustaad/shared';
import { configured, env } from '../config/env.js';
import { validateConsent } from '../lib/consent.js';
import { badRequest, notConfigured, notFound } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { body } from '../middleware/validate.js';
import { Teacher, TeacherAvatar, type TeacherDoc } from '../models/index.js';
import { cloneVoice, deleteVoice, ttsBytes } from '../services/cartesia.js';
import { SETTING_KEYS, allowVoiceOnlyWithoutAvatar, setSetting } from '../services/settings.js';
import { deleteFile, putFile } from '../services/storage.js';
import { z } from 'zod';

export const avatarRouter = Router();

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const VOICE_TYPES = ['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave', 'video/webm'];
export const PHOTO_MAX = 8 * 1024 * 1024;
export const VOICE_MAX = 15 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: VOICE_MAX, files: 2 },
  fileFilter: (_req, file, cb) => {
    const mime = file.mimetype.split(';')[0]!;
    if (file.fieldname === 'photo' && PHOTO_TYPES.includes(mime)) return cb(null, true);
    if (file.fieldname === 'voiceSample' && VOICE_TYPES.includes(mime)) return cb(null, true);
    cb(badRequest(file.fieldname === 'photo' ? 'Photo must be JPG, PNG or WebP' : 'Voice sample must be WebM, OGG, MP3 or WAV', 'unsupported_type'));
  },
}).fields([
  { name: 'photo', maxCount: 1 },
  { name: 'voiceSample', maxCount: 1 },
]);

async function teacherForUser(userId: Types.ObjectId) {
  const t = await Teacher.findOne({ userId }).lean<TeacherDoc>();
  if (!t) throw notFound('Teacher profile linked to your account (ask an admin to link it)');
  return t;
}

function publicAvatar(a: Record<string, unknown> | null) {
  if (!a) return { status: 'none' };
  const { voiceSamplePublicId: _v, photoPublicId: _p, voiceSampleUrl: _vu, ...rest } = a;
  return rest;
}

async function saveAvatar(req: Request, teacher: TeacherDoc, onBehalf: boolean) {
  const files = req.files as Record<string, Express.Multer.File[]> | undefined;
  const photo = files?.photo?.[0];
  const voice = files?.voiceSample?.[0];
  const consent = validateConsent(req.body, teacher.name, onBehalf);
  if (!consent.ok) throw badRequest(consent.reason, 'consent_required');
  if (!photo || !voice) throw badRequest('Both a photo and a voice sample are required', 'files_required');
  if (photo.size > PHOTO_MAX) throw badRequest('Photo must be 8 MB or smaller', 'too_large');
  if (!configured().cloudinary) throw notConfigured('cloudinary');

  // strip EXIF (sharp drops metadata by default), fix orientation, cap height at 1024 px
  const cleanPhoto = await sharp(photo.buffer).rotate().resize({ height: 1024, withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
  const previous = await TeacherAvatar.findOne({ teacherId: teacher._id }).lean();

  const storedPhoto = await putFile(cleanPhoto, { folder: `avatars/${teacher._id}`, filename: 'photo.jpg', mimeType: 'image/jpeg', visibility: 'public' });
  const voiceMime = voice.mimetype.split(';')[0]!;
  const storedVoice = await putFile(voice.buffer, { folder: `avatars/${teacher._id}`, filename: voice.originalname || 'voice.webm', mimeType: voiceMime, visibility: 'private' });

  await TeacherAvatar.updateOne(
    { teacherId: teacher._id },
    {
      $set: {
        status: 'processing',
        statusReason: undefined,
        photoUrl: storedPhoto.url,
        photoPublicId: storedPhoto.publicId,
        voiceSampleUrl: storedVoice.url,
        voiceSamplePublicId: storedVoice.publicId,
        cartesiaVoiceId: undefined,
        withdrawnAt: undefined,
        consent: {
          given: true,
          givenByUserId: req.user!._id,
          onBehalf,
          statementVersion: CONSENT_VERSION,
          statementText: consent.text,
          at: new Date(),
          ip: req.ip,
        },
      },
    },
    { upsert: true },
  );

  // clean up the previous set of assets
  if (previous) {
    await Promise.allSettled([
      deleteFile(previous.photoPublicId, 'image', 'public'),
      deleteFile(previous.voiceSamplePublicId, 'video', 'private'),
      previous.cartesiaVoiceId ? deleteVoice(previous.cartesiaVoiceId) : Promise.resolve(),
    ]);
  }

  // clone voice (or fall back to the default stock voice)
  let status: 'ready' | 'failed' = 'ready';
  let statusReason: string | undefined;
  let cartesiaVoiceId: string | undefined;
  if (configured().cartesia) {
    try {
      cartesiaVoiceId = await cloneVoice({ clip: voice.buffer, filename: voice.originalname || 'voice.webm', mimeType: voiceMime, name: `ustaad-${teacher._id}` });
    } catch (err) {
      logger.error({ err }, 'Voice clone failed');
      status = 'failed';
      statusReason = err instanceof Error ? err.message : 'Voice cloning failed';
    }
  } else {
    statusReason = 'Cartesia not configured: lessons will use the default voice';
  }
  await TeacherAvatar.updateOne({ teacherId: teacher._id }, { status, statusReason, cartesiaVoiceId });
  await Teacher.updateOne({ _id: teacher._id }, { photoUrl: storedPhoto.url });
  return TeacherAvatar.findOne({ teacherId: teacher._id }).lean();
}

export async function withdrawAvatar(teacherId: Types.ObjectId) {
  const a = await TeacherAvatar.findOne({ teacherId }).lean();
  if (!a) throw notFound('Avatar');
  if (a.cartesiaVoiceId) await deleteVoice(a.cartesiaVoiceId);
  await Promise.all([deleteFile(a.photoPublicId, 'image', 'public'), deleteFile(a.voiceSamplePublicId, 'video', 'private')]);
  await TeacherAvatar.updateOne(
    { teacherId },
    {
      $set: { status: 'withdrawn', withdrawnAt: new Date(), 'consent.given': false },
      $unset: { photoUrl: 1, photoPublicId: 1, voiceSampleUrl: 1, voiceSamplePublicId: 1, cartesiaVoiceId: 1 },
    },
  );
  await Teacher.updateOne({ _id: teacherId }, { $unset: { photoUrl: 1 } });
  return TeacherAvatar.findOne({ teacherId }).lean();
}

async function testVoice(teacherId: Types.ObjectId, name: string) {
  if (!configured().cartesia) throw notConfigured('cartesia');
  const a = await TeacherAvatar.findOne({ teacherId }).lean();
  const voice = a?.cartesiaVoiceId ?? env.CARTESIA_DEFAULT_VOICE_ID;
  if (!voice) throw badRequest('No cloned voice yet and no CARTESIA_DEFAULT_VOICE_ID set');
  return ttsBytes(`Assalam o Alaikum. I'm the AI version of ${name}. Let's revise together.`, voice);
}

const services = () => ({ cloudinary: configured().cloudinary, cartesia: configured().cartesia, lemonslice: configured().lemonslice });

// ---- teacher (self)
avatarRouter.get('/teacher/avatar', requireAuth, requireRole('teacher'), async (req, res) => {
  const t = await teacherForUser(req.user!._id);
  res.json({ teacher: t, avatar: publicAvatar(await TeacherAvatar.findOne({ teacherId: t._id }).lean()), services: services() });
});
avatarRouter.post('/teacher/avatar', aiLimiter, requireAuth, requireRole('teacher'), upload, async (req, res) => {
  const t = await teacherForUser(req.user!._id);
  res.json({ avatar: publicAvatar(await saveAvatar(req, t, false)) });
});
avatarRouter.delete('/teacher/avatar', requireAuth, requireRole('teacher'), async (req, res) => {
  const t = await teacherForUser(req.user!._id);
  res.json({ avatar: publicAvatar(await withdrawAvatar(t._id)) });
});
avatarRouter.post('/teacher/avatar/test-voice', aiLimiter, requireAuth, requireRole('teacher'), async (req, res) => {
  const t = await teacherForUser(req.user!._id);
  res.type('audio/mpeg').send(await testVoice(t._id, `${t.title ?? ''} ${t.name}`.trim()));
});

// ---- admin on behalf
async function teacherById(id: string) {
  const t = await Teacher.findById(objectId.parse(id)).lean<TeacherDoc>();
  if (!t) throw notFound('Teacher');
  return t;
}
avatarRouter.get('/admin/teachers/:id/avatar', requireAuth, requireRole('admin'), async (req, res) => {
  const t = await teacherById(String(req.params.id));
  res.json({ teacher: t, avatar: publicAvatar(await TeacherAvatar.findOne({ teacherId: t._id }).lean()), services: services() });
});
avatarRouter.post('/admin/teachers/:id/avatar', aiLimiter, requireAuth, requireRole('admin'), upload, async (req, res) => {
  const t = await teacherById(String(req.params.id));
  res.json({ avatar: publicAvatar(await saveAvatar(req, t, true)) });
});
avatarRouter.delete('/admin/teachers/:id/avatar', requireAuth, requireRole('admin'), async (req, res) => {
  const t = await teacherById(String(req.params.id));
  res.json({ avatar: publicAvatar(await withdrawAvatar(t._id)) });
});
avatarRouter.post('/admin/teachers/:id/avatar/test-voice', aiLimiter, requireAuth, requireRole('admin'), async (req, res) => {
  const t = await teacherById(String(req.params.id));
  res.type('audio/mpeg').send(await testVoice(t._id, `${t.title ?? ''} ${t.name}`.trim()));
});

// ---- admin setting: what happens when a teacher has no ready avatar
avatarRouter.get('/admin/settings/lessons', requireAuth, requireRole('admin'), async (_req, res) => {
  res.json({ allowVoiceOnlyWithoutAvatar: await allowVoiceOnlyWithoutAvatar() });
});
avatarRouter.patch('/admin/settings/lessons', requireAuth, requireRole('admin'), async (req, res) => {
  const { allowVoiceOnlyWithoutAvatar: v } = body(req, z.object({ allowVoiceOnlyWithoutAvatar: z.boolean() }));
  await setSetting(SETTING_KEYS.allowVoiceOnly, v);
  res.json({ allowVoiceOnlyWithoutAvatar: v });
});

