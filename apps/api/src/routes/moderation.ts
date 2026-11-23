import { Router } from 'express';
import { objectId, rejectInput } from '@ustaad/shared';
import { forbidden, notFound } from '../lib/errors.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { body } from '../middleware/validate.js';
import { Chunk, Material, User, type UserDoc } from '../models/index.js';
import { canModerate } from '../services/access.js';
import { notify } from '../services/notifications.js';

export const moderationRouter = Router();
moderationRouter.use('/moderation', requireAuth, requireRole('moderator'));

moderationRouter.get('/moderation/queue', async (req, res) => {
  const user = req.user!;
  const filter: Record<string, unknown> = { status: { $in: ['pending_review', 'processing', 'uploaded', 'failed'] } };
  if (user.role !== 'admin') filter.universityId = user.universityId;
  if (user.role === 'moderator' && user.moderatorOfOfferingIds?.length) filter.offeringId = { $in: user.moderatorOfOfferingIds };
  const items = await Material.find(filter)
    .populate('courseId', 'code title')
    .populate('teacherId', 'name title')
    .populate('uploadedBy', 'name email reputation')
    .populate('duplicateOf', 'title year examType')
    .sort({ createdAt: 1 })
    .limit(100)
    .lean();
  const chunkCounts = await Chunk.aggregate<{ _id: unknown; n: number }>([
    { $match: { materialId: { $in: items.map((i) => i._id) } } },
    { $group: { _id: '$materialId', n: { $sum: 1 } } },
  ]);
  res.json({
    items: items.map((i) => ({ ...i, chunkCount: chunkCounts.find((c) => String(c._id) === String(i._id))?.n ?? 0 })),
  });
});

async function loadForModeration(id: string, user: UserDoc) {
  const m = await Material.findById(objectId.parse(id));
  if (!m) throw notFound('Material');
  if (user.role !== 'admin' && String(m.universityId) !== String(user.universityId)) throw forbidden();
  if (!canModerate(user, m.offeringId)) throw forbidden('You do not moderate this course');
  return m;
}

export async function approveMaterial(materialId: string, rewardUploader = true) {
  const m = await Material.findById(materialId);
  if (!m) throw notFound('Material');
  const wasApproved = m.status === 'approved';
  m.status = 'approved';
  m.rejectReason = undefined;
  await m.save();
  await Chunk.updateMany({ materialId: m._id }, { status: 'approved' });
  if (!wasApproved && rewardUploader) {
    await User.updateOne({ _id: m.uploadedBy }, { $inc: { reputation: 10 } });
    await notify(m.uploadedBy, {
      type: 'material_approved',
      title: 'Your upload was approved',
      body: `"${m.title}" is now live. +10 reputation.`,
      link: m.offeringId ? `/courses/${m.offeringId}?tab=materials` : undefined,
    });
  }
  return m;
}

moderationRouter.post('/moderation/materials/:id/approve', async (req, res) => {
  const m = await loadForModeration(String(req.params.id), req.user!);
  const approved = await approveMaterial(String(m._id));
  res.json({ material: approved.toObject() });
});

moderationRouter.post('/moderation/materials/:id/reject', async (req, res) => {
  const { reason } = body(req, rejectInput);
  const m = await loadForModeration(String(req.params.id), req.user!);
  m.status = 'rejected';
  m.rejectReason = reason;
  await m.save();
  await Chunk.updateMany({ materialId: m._id }, { status: 'rejected' });
  await notify(m.uploadedBy, { type: 'material_rejected', title: 'Upload not approved', body: `"${m.title}": ${reason}` });
  res.json({ material: m.toObject() });
});
