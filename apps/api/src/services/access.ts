import type { Types } from 'mongoose';
import { forbidden, notFound } from '../lib/errors.js';
import { Enrollment, Offering, type OfferingDoc, type UserDoc } from '../models/index.js';

export async function getOffering(id: string | Types.ObjectId): Promise<OfferingDoc> {
  const off = await Offering.findById(id).lean<OfferingDoc>();
  if (!off) throw notFound('Offering');
  return off;
}

/** Same-university check (admins see everything). */
export function assertUniversity(user: UserDoc, universityId: Types.ObjectId | string) {
  if (user.role === 'admin') return;
  if (!user.universityId || String(user.universityId) !== String(universityId)) {
    throw forbidden('This belongs to another university');
  }
}

export async function isEnrolled(userId: Types.ObjectId | string, offeringId: Types.ObjectId | string) {
  return !!(await Enrollment.exists({ userId, offeringId, active: true }));
}

/** Students must be enrolled; staff only need the same university. */
export async function assertCanUseOffering(user: UserDoc, offering: OfferingDoc) {
  assertUniversity(user, offering.universityId);
  if (user.role === 'student' && !(await isEnrolled(user._id, offering._id))) {
    throw forbidden('You are not enrolled in this course');
  }
}

export function canModerate(user: UserDoc, offeringId?: Types.ObjectId | string | null) {
  if (user.role === 'admin') return true;
  if (user.role !== 'moderator') return false;
  const scoped = user.moderatorOfOfferingIds ?? [];
  if (scoped.length === 0) return true;
  return !!offeringId && scoped.some((o) => String(o) === String(offeringId));
}
