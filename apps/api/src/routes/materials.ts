import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { EXAM_TYPES, MATERIAL_KINDS, materialMetaInput, objectId } from '@ustaad/shared';
import { env } from '../config/env.js';
import { badRequest, notFound } from '../lib/errors.js';
import { isStaff, requireAuth } from '../middleware/auth.js';
import { generalLimiter } from '../middleware/rateLimit.js';
import { query } from '../middleware/validate.js';
import { Course, Material, Offering, Teacher, type UserDoc } from '../models/index.js';
import { assertCanUseOffering, assertUniversity, getOffering } from '../services/access.js';
import { getFileBuffer, putFile, signedUrl } from '../services/storage.js';
import { triggerIngest } from '../workflows/trigger.js';

export const materialsRouter = Router();

export const ALLOWED_TYPES: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'text/plain': '.txt',
  'text/markdown': '.md',
};
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    // Some browsers send markdown as octet-stream; trust the extension for .md
    if (file.originalname.toLowerCase().endsWith('.md')) file.mimetype = 'text/markdown';
    if (ALLOWED_TYPES[file.mimetype]) cb(null, true);
    else cb(badRequest('Unsupported file type. Use PDF, image, DOCX, PPTX, TXT or MD.', 'unsupported_type'));
  },
});

materialsRouter.post('/materials', generalLimiter, requireAuth, upload.single('file'), async (req, res) => {
  if (!req.file) throw badRequest('Attach a file', 'file_required');
  const meta = materialMetaInput.parse(req.body);
  const user = req.user!;

  let courseId: string, teacherId: string, universityId: string, offeringId: string | undefined;
  if (meta.offeringId) {
    const off = await getOffering(meta.offeringId);
    await assertCanUseOffering(user, off);
    courseId = String(off.courseId);
    teacherId = String(off.teacherId);
    universityId = String(off.universityId);
    offeringId = String(off._id);
  } else {
    const [course, teacher] = await Promise.all([Course.findById(meta.courseId).lean(), Teacher.findById(meta.teacherId).lean()]);
    if (!course || !teacher || String(course.universityId) !== String(teacher.universityId)) {
      throw badRequest('Course and teacher do not match');
    }
    assertUniversity(user, course.universityId);
    courseId = String(course._id);
    teacherId = String(teacher._id);
    universityId = String(course.universityId);
    const off = await Offering.findOne({ courseId, teacherId }).sort({ createdAt: -1 }).lean();
    offeringId = off ? String(off._id) : undefined;
  }

  const stored = await putFile(req.file.buffer, {
    folder: `materials/${courseId}`,
    filename: req.file.originalname || `upload${ALLOWED_TYPES[req.file.mimetype]}`,
    mimeType: req.file.mimetype,
    visibility: 'private',
  });

  const material = await Material.create({
    universityId,
    courseId,
    teacherId,
    offeringId,
    uploadedBy: user._id,
    kind: meta.kind,
    examType: meta.examType ?? (meta.kind === 'quiz' ? 'quiz' : meta.kind === 'assignment' ? 'assignment' : undefined),
    year: meta.year,
    term: meta.term,
    title: meta.title,
    fileUrl: stored.url,
    filePublicId: stored.publicId,
    fileResourceType: stored.resourceType,
    mimeType: req.file.mimetype,
    sizeBytes: req.file.size,
    pages: stored.pages,
    status: 'uploaded',
  });
  const via = await triggerIngest(String(material._id));
  res.status(201).json({ material: material.toObject(), ingest: via });
});

materialsRouter.get('/offerings/:id/materials', requireAuth, async (req, res) => {
  const off = await getOffering(objectId.parse(req.params.id));
  await assertCanUseOffering(req.user!, off);
  const q = query(
    req,
    z.object({
      kind: z.enum(MATERIAL_KINDS).optional(),
      examType: z.enum(EXAM_TYPES).optional(),
      year: z.coerce.number().int().optional(),
    }),
  );
  const filter: Record<string, unknown> = { courseId: off.courseId, teacherId: off.teacherId, status: 'approved', ...q };
  const items = await Material.find(filter)
    .select('-aiClassification -extractedTextPreview')
    .sort({ year: -1, createdAt: -1 })
    .lean();
  const years = await Material.distinct('year', { courseId: off.courseId, teacherId: off.teacherId, status: 'approved' });
  res.json({ items, years: years.filter(Boolean).sort((a, b) => b - a) });
});

/** The current user's own uploads (upload page status polling). */
materialsRouter.get('/me/uploads', requireAuth, async (req, res) => {
  const items = await Material.find({ uploadedBy: req.user!._id })
    .select('title kind examType year status rejectReason error createdAt courseId flags')
    .populate('courseId', 'code title')
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  res.json({ items });
});

async function loadVisibleMaterial(id: string, user: UserDoc, withText = false) {
  const m = await Material.findById(objectId.parse(id)).select(withText ? '+inlineText' : '').lean();
  if (!m) throw notFound('Material');
  assertUniversity(user, m.universityId);
  const mine = String(m.uploadedBy) === String(user._id);
  if (m.status !== 'approved' && !mine && !isStaff(user) && user.role !== 'moderator') throw notFound('Material');
  return m;
}

materialsRouter.get('/materials/:id', requireAuth, async (req, res) => {
  const m = await loadVisibleMaterial(String(req.params.id), req.user!);
  const [course, teacher] = await Promise.all([
    Course.findById(m.courseId).select('code title').lean(),
    Teacher.findById(m.teacherId).select('name title').lean(),
  ]);
  res.json({ material: m, course, teacher });
});

/** Redirects to a short-lived signed URL, or streams the file for local storage / inline sample text. */
materialsRouter.get('/materials/:id/file', requireAuth, async (req, res) => {
  const m = await loadVisibleMaterial(String(req.params.id), req.user!, true);
  // allow the web app to show the file in an <iframe> preview
  res.removeHeader('X-Frame-Options');
  res.setHeader('Content-Security-Policy', `frame-ancestors 'self' ${env.WEB_URL.split(',').join(' ')}`);
  if (m.inlineText && !m.filePublicId) {
    res.type('text/markdown').send(m.inlineText);
    return;
  }
  const url = signedUrl(m.filePublicId, m.fileResourceType ?? 'raw', 300);
  if (url) {
    if (req.query.json) res.json({ url });
    else res.redirect(url);
    return;
  }
  const buf = await getFileBuffer(m.filePublicId, m.fileResourceType ?? 'raw', m.fileUrl);
  const ext = ALLOWED_TYPES[m.mimeType] ?? path.extname(m.filePublicId);
  res.setHeader('content-type', m.mimeType);
  res.setHeader('content-disposition', `inline; filename="${m.title.replace(/[^\w.-]+/g, '_')}${ext}"`);
  res.send(buf);
});
