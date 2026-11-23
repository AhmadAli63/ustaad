import { Router } from 'express';
import { objectId } from '@ustaad/shared';
import { requireAuth } from '../middleware/auth.js';
import { Notification } from '../models/index.js';

export const notificationsRouter = Router();

notificationsRouter.get('/notifications', requireAuth, async (req, res) => {
  const items = await Notification.find({ userId: req.user!._id }).sort({ createdAt: -1 }).limit(50).lean();
  const unread = await Notification.countDocuments({ userId: req.user!._id, read: false });
  res.json({ items, unread });
});

notificationsRouter.post('/notifications/:id/read', requireAuth, async (req, res) => {
  await Notification.updateOne({ _id: objectId.parse(req.params.id), userId: req.user!._id }, { read: true });
  res.json({ ok: true });
});

notificationsRouter.post('/notifications/read-all', requireAuth, async (req, res) => {
  await Notification.updateMany({ userId: req.user!._id, read: false }, { read: true });
  res.json({ ok: true });
});
