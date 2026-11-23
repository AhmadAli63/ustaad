import type { Types } from 'mongoose';
import { Notification, User } from '../models/index.js';

type Id = Types.ObjectId | string;

export async function notify(userId: Id, n: { type: string; title: string; body?: string; link?: string }) {
  return Notification.create({ userId, ...n });
}

/** Notify moderators responsible for an offering (falls back to all moderators/admins of the university). */
export async function notifyModerators(
  opts: { universityId: Id; offeringId?: Id | null },
  n: { type: string; title: string; body?: string; link?: string },
) {
  const scoped = opts.offeringId
    ? await User.find({ role: 'moderator', moderatorOfOfferingIds: opts.offeringId }).select('_id').lean()
    : [];
  const targets = scoped.length
    ? scoped
    : await User.find({ role: { $in: ['moderator', 'admin'] }, $or: [{ universityId: opts.universityId }, { role: 'admin' }] })
        .select('_id')
        .lean();
  await Notification.insertMany(targets.map((u) => ({ userId: u._id, ...n })));
  return targets.length;
}
