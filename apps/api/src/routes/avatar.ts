import { Router, type Request } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import type { Types } from 'mongoose';
import { CONSENT_VERSION, objectId } from '@ustaad/shared';
import { avatarProvider, configured, voiceProvider } from '../config/env.js';
import { validateConsent } from '../lib/consent.js';
import { badRequest, notConfigured, notFound } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { body } from '../middleware/validate.js';
import { Teacher, TeacherAvatar, type TeacherDoc } from '../models/index.js';
import { createAvatar as createAnamAvatar, deleteAvatar as deleteAnamAvatar } from '../services/anam.js';
import { cloneTeacherVoice, deleteTeacherVoice, lookupExternalVoice, referenceVoiceAvailable, sampleVoice, transcribeSample } from '../services/voice.js';
import { ttsBytesWithReference } from '../services/fishaudio.js';
import { isCloneLimitError } from '../services/fishaudio.js';
import { SETTING_KEYS, allowVoiceOnlyWithoutAvatar, setSetting } from '../services/settings.js';
import { deleteFile, getFileBuffer, putFile } from '../services/storage.js';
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
  return { ...rest, hasVoiceSample: !!a.voiceSamplePublicId };
}

const VOICE_FIELDS = ['cartesiaVoiceId', 'voiceProvider', 'voiceId', 'voiceExternal', 'voiceReference', 'voiceReferenceText'] as const;
const REFERENCE_NOTE = 'Voice: Fish Audio copies the voice from the sample on every lesson (free, no clone needed)';

/**
 * Create or update a teacher's avatar. Either file may be left out when one is already stored: only the parts that
 * changed (or that failed last time) are redone, so a failed video avatar doesn't mean re-recording the voice.
 * With no files at all it is a retry of whatever isn't working yet, under the consent already on record.
 */
async function saveAvatar(req: Request, teacher: TeacherDoc, onBehalf: boolean) {
  const files = req.files as Record<string, Express.Multer.File[]> | undefined;
  const photo = files?.photo?.[0];
  const voice = files?.voiceSample?.[0];
  const previous = await TeacherAvatar.findOne({ teacherId: teacher._id }).lean();
  const stored = previous && previous.status !== 'withdrawn' && previous.consent?.given ? previous : null;
  const retry = !photo && !voice;

  let consent: { text: string } | null = null;
  if (retry) {
    if (!stored?.photoPublicId || !stored.voiceSamplePublicId) throw badRequest('Both a photo and a voice sample are required', 'files_required');
  } else {
    const c = validateConsent(req.body, teacher.name, onBehalf);
    if (!c.ok) throw badRequest(c.reason, 'consent_required');
    consent = c;
    if (!photo && !stored?.photoPublicId) throw badRequest('A photo is required', 'files_required');
    if (!voice && !stored?.voiceSamplePublicId) throw badRequest('A voice sample is required', 'files_required');
  }
  if (photo && photo.size > PHOTO_MAX) throw badRequest('Photo must be 8 MB or smaller', 'too_large');
  if (!configured().cloudinary) throw notConfigured('cloudinary');

  const video = avatarProvider();
  const voiceWorks = !!(stored && (stored.voiceReference || stored.voiceId || stored.cartesiaVoiceId));
  const videoWorks = !!stored && (video === 'anam' ? !!stored.anamAvatarId : true);
  const redoVoice = !!voice || !voiceWorks;
  const redoVideo = !!photo || !videoWorks;

  const set: Record<string, unknown> = { status: 'processing', withdrawnAt: undefined };
  const unset: Record<string, 1> = { statusReason: 1 };

  // photo: strip EXIF (sharp drops metadata by default), fix orientation, cap height at 1024 px
  let photoBuffer: Buffer | null = null;
  let photoUrl = stored?.photoUrl;
  if (photo) {
    photoBuffer = await sharp(photo.buffer).rotate().resize({ height: 1024, withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
    const p = await putFile(photoBuffer, { folder: `avatars/${teacher._id}`, filename: 'photo.jpg', mimeType: 'image/jpeg', visibility: 'public' });
    Object.assign(set, { photoUrl: p.url, photoPublicId: p.publicId });
    photoUrl = p.url;
  }
  let voiceBuffer: Buffer | null = voice?.buffer ?? null;
  let voiceMime = voice ? voice.mimetype.split(';')[0]! : 'audio/webm';
  let voiceName = voice?.originalname || 'voice.webm';
  if (voice) {
    const v = await putFile(voice.buffer, { folder: `avatars/${teacher._id}`, filename: voiceName, mimeType: voiceMime, visibility: 'private' });
    Object.assign(set, { voiceSampleUrl: v.url, voiceSamplePublicId: v.publicId });
  }
  if (redoVoice) for (const f of VOICE_FIELDS) unset[f] = 1;
  if (redoVideo) Object.assign(unset, { avatarProvider: 1, anamAvatarId: 1 });
  if (consent) {
    set.consent = {
      given: true,
      givenByUserId: req.user!._id,
      onBehalf,
      statementVersion: CONSENT_VERSION,
      statementText: consent.text,
      at: new Date(),
      ip: req.ip,
    };
  }
  await TeacherAvatar.updateOne({ teacherId: teacher._id }, { $set: set, $unset: unset }, { upsert: true });

  // clean up only what was replaced
  if (previous) {
    await Promise.allSettled([
      photo && previous.photoPublicId ? deleteFile(previous.photoPublicId, 'image', 'public') : Promise.resolve(),
      voice && previous.voiceSamplePublicId ? deleteFile(previous.voiceSamplePublicId, 'video', 'private') : Promise.resolve(),
      redoVoice && !previous.voiceExternal
        ? deleteTeacherVoice(previous.voiceProvider ?? (previous.cartesiaVoiceId ? 'cartesia' : null), previous.voiceId ?? previous.cartesiaVoiceId)
        : Promise.resolve(),
      redoVideo && previous.anamAvatarId ? deleteAnamAvatar(previous.anamAvatarId) : Promise.resolve(),
    ]);
  }

  let status: 'ready' | 'failed' = 'ready';
  const notes: string[] = [];
  const update: Record<string, unknown> = {};

  // voice: clone it (ElevenLabs / Fish Audio / Cartesia), or fall back to a Fish Audio reference clip
  if (redoVoice) {
    if (!voiceBuffer) {
      voiceBuffer = await getFileBuffer(stored!.voiceSamplePublicId!, 'video', stored!.voiceSampleUrl ?? undefined);
      voiceName = stored!.voiceSamplePublicId!.split('/').pop() || voiceName;
      if (voiceName.endsWith('.ogg')) voiceMime = 'audio/ogg';
    }
    let cloneError: unknown = null;
    try {
      const cloned = await cloneTeacherVoice({ clip: voiceBuffer, filename: voiceName, mimeType: voiceMime, name: `ustaad-${teacher._id}` });
      if (cloned) Object.assign(update, { voiceProvider: cloned.provider, voiceId: cloned.voiceId });
      else if (!referenceVoiceAvailable()) notes.push('No voice-clone provider configured (ELEVENLABS_API_KEY or FISH_API_KEY): lessons use a stock voice');
    } catch (err) {
      logger.warn({ err }, 'Voice clone failed');
      cloneError = err;
    }
    if (!update.voiceId && referenceVoiceAvailable()) {
      // free plans can't create clones: use the sample itself as a Fish Audio reference clip (zero-shot)
      Object.assign(update, { voiceProvider: 'fishaudio', voiceReference: true, voiceReferenceText: await transcribeSample(voiceBuffer, voiceMime) });
      notes.push(REFERENCE_NOTE);
    } else if (cloneError) {
      status = 'failed';
      notes.push(
        isCloneLimitError(cloneError)
          ? "Fish Audio's free API can't create voice clones. Clone the voice for free on fish.audio (website), then paste its voice ID under “Use an existing voice”."
          : cloneError instanceof Error
            ? `Voice: ${cloneError.message}`
            : 'Voice cloning failed',
      );
    }
  } else if (stored?.voiceReference) {
    notes.push(REFERENCE_NOTE);
  }

  // video avatar: Anam builds one from the photo; LemonSlice needs only the photo URL
  if (redoVideo) {
    if (video === 'anam') {
      try {
        if (!photoBuffer) photoBuffer = await getFileBuffer(stored!.photoPublicId!, 'image', stored!.photoUrl ?? undefined);
        update.anamAvatarId = await createAnamAvatar(photoBuffer, `${teacher.title ?? ''} ${teacher.name}`.trim());
        update.avatarProvider = 'anam';
      } catch (err) {
        logger.error({ err }, 'Anam avatar creation failed');
        status = 'failed';
        notes.push(`Video avatar: ${err instanceof Error ? err.message : 'creation failed'}. Press Retry: the photo and voice are kept.`);
      }
    } else if (video === 'lemonslice') {
      update.avatarProvider = 'lemonslice';
    } else {
      notes.push('No video-avatar provider configured (ANAM_API_KEY or LEMONSLICE_API_KEY): lessons are voice-only with the photo');
    }
  }
  await TeacherAvatar.updateOne({ teacherId: teacher._id }, { status, statusReason: notes.join(' · ') || undefined, ...update });
  if (photo) await Teacher.updateOne({ _id: teacher._id }, { photoUrl });
  return TeacherAvatar.findOne({ teacherId: teacher._id }).lean();
}

export async function withdrawAvatar(teacherId: Types.ObjectId) {
  const a = await TeacherAvatar.findOne({ teacherId }).lean();
  if (!a) throw notFound('Avatar');
  if (!a.voiceExternal) await deleteTeacherVoice(a.voiceProvider ?? (a.cartesiaVoiceId ? 'cartesia' : null), a.voiceId ?? a.cartesiaVoiceId);
  if (a.anamAvatarId) await deleteAnamAvatar(a.anamAvatarId);
  await Promise.all([deleteFile(a.photoPublicId, 'image', 'public'), deleteFile(a.voiceSamplePublicId, 'video', 'private')]);
  await TeacherAvatar.updateOne(
    { teacherId },
    {
      $set: { status: 'withdrawn', withdrawnAt: new Date(), 'consent.given': false },
      $unset: {
        photoUrl: 1,
        photoPublicId: 1,
        voiceSampleUrl: 1,
        voiceSamplePublicId: 1,
        cartesiaVoiceId: 1,
        voiceProvider: 1,
        voiceId: 1,
        voiceExternal: 1,
        voiceReference: 1,
        voiceReferenceText: 1,
        avatarProvider: 1,
        anamAvatarId: 1,
      },
    },
  );
  await Teacher.updateOne({ _id: teacherId }, { $unset: { photoUrl: 1 } });
  return TeacherAvatar.findOne({ teacherId }).lean();
}

async function testVoice(teacherId: Types.ObjectId, name: string) {
  const a = await TeacherAvatar.findOne({ teacherId }).lean();
  if (a?.voiceReference && a.voiceSamplePublicId && referenceVoiceAvailable()) {
    const audio = await getFileBuffer(a.voiceSamplePublicId, 'video');
    return ttsBytesWithReference(`Assalam o Alaikum. I'm the AI version of ${name}. Let's revise together.`, { audio, text: a.voiceReferenceText ?? '' });
  }
  const provider = a?.voiceProvider ?? (a?.cartesiaVoiceId ? 'cartesia' : null);
  return sampleVoice(`Assalam o Alaikum. I'm the AI version of ${name}. Let's revise together.`, provider, a?.voiceId ?? a?.cartesiaVoiceId);
}

const services = () => ({ cloudinary: configured().cloudinary, voice: voiceProvider(), video: avatarProvider(), fishReference: referenceVoiceAvailable() });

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

/**
 * Attach a voice that was cloned outside Ustaad (e.g. on fish.audio's free website plan) to an existing avatar.
 * Consent must already be on record from the photo/voice upload.
 */
async function attachVoice(teacherId: Types.ObjectId, voiceId: string) {
  const a = await TeacherAvatar.findOne({ teacherId }).lean();
  if (!a?.consent?.given || !a.photoUrl) throw badRequest('Upload the photo and voice sample with consent first');
  const provider = voiceProvider();
  if (!provider) throw badRequest('No voice provider configured (ELEVENLABS_API_KEY or FISH_API_KEY)');
  const voice = await lookupExternalVoice(provider, voiceId.trim());
  // a pasted voice belongs to the user's Fish account: Ustaad never deletes it (voiceExternal)
  const videoOk = a.avatarProvider !== 'anam' || !!a.anamAvatarId;
  await TeacherAvatar.updateOne(
    { teacherId },
    {
      voiceProvider: provider,
      voiceId: voice.id,
      voiceExternal: true,
      voiceReference: false,
      status: videoOk ? 'ready' : 'failed',
      statusReason: videoOk ? `Using ${provider === 'elevenlabs' ? 'ElevenLabs' : 'Fish Audio'} voice “${voice.title || voice.id}”` : a.statusReason,
    },
  );
  return TeacherAvatar.findOne({ teacherId }).lean();
}
/** Switch an existing avatar to the free Fish Audio reference-clip voice (uses the consented sample already on file). */
async function useReferenceVoice(teacherId: Types.ObjectId) {
  const a = await TeacherAvatar.findOne({ teacherId }).lean();
  if (!a?.consent?.given || !a.voiceSamplePublicId) throw badRequest('Upload the photo and voice sample with consent first');
  if (!referenceVoiceAvailable()) throw notConfigured('fishaudio');
  const audio = await getFileBuffer(a.voiceSamplePublicId, 'video');
  const text = await transcribeSample(audio, 'audio/webm');
  if (a.voiceId && !a.voiceExternal) await deleteTeacherVoice(a.voiceProvider, a.voiceId).catch((err) => logger.warn({ err }, 'Old voice delete failed'));
  const videoOk = a.avatarProvider !== 'anam' || !!a.anamAvatarId;
  await TeacherAvatar.updateOne(
    { teacherId },
    {
      $set: {
        voiceProvider: 'fishaudio',
        voiceReference: true,
        voiceReferenceText: text,
        status: videoOk ? 'ready' : 'failed',
        statusReason: videoOk ? 'Voice: Fish Audio copies the voice from the sample on every lesson (free, no clone needed)' : a.statusReason,
      },
      $unset: { voiceId: 1, voiceExternal: 1, cartesiaVoiceId: 1 },
    },
  );
  return TeacherAvatar.findOne({ teacherId }).lean();
}
avatarRouter.put('/teacher/avatar/voice-reference', aiLimiter, requireAuth, requireRole('teacher'), async (req, res) => {
  const t = await teacherForUser(req.user!._id);
  res.json({ avatar: publicAvatar(await useReferenceVoice(t._id)) });
});
avatarRouter.put('/admin/teachers/:id/avatar/voice-reference', aiLimiter, requireAuth, requireRole('admin'), async (req, res) => {
  const t = await teacherById(String(req.params.id));
  res.json({ avatar: publicAvatar(await useReferenceVoice(t._id)) });
});

const voiceIdInput = z.object({ voiceId: z.string().trim().min(8).max(100) });

avatarRouter.put('/teacher/avatar/voice', requireAuth, requireRole('teacher'), async (req, res) => {
  const t = await teacherForUser(req.user!._id);
  res.json({ avatar: publicAvatar(await attachVoice(t._id, body(req, voiceIdInput).voiceId)) });
});
avatarRouter.put('/admin/teachers/:id/avatar/voice', requireAuth, requireRole('admin'), async (req, res) => {
  const t = await teacherById(String(req.params.id));
  res.json({ avatar: publicAvatar(await attachVoice(t._id, body(req, voiceIdInput).voiceId)) });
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

