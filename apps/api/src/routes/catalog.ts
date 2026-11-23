import { Router } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { objectId, onboardingInput, profileInput } from '@ustaad/shared';
import { badRequest, notFound } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { body, query } from '../middleware/validate.js';
import {
  Course,
  Degree,
  Department,
  Enrollment,
  Material,
  Offering,
  Teacher,
  TeacherAvatar,
  University,
  User,
  type UserDoc,
} from '../models/index.js';
import { assertCanUseOffering, getOffering } from '../services/access.js';
import { triggerPlan } from '../workflows/trigger.js';
import { publicUser } from './auth.js';

export const catalogRouter = Router();

catalogRouter.get('/universities', async (_req, res) => {
  res.json({ items: await University.find({ active: true }).sort({ name: 1 }).lean() });
});

catalogRouter.get('/universities/:id/departments', async (req, res) => {
  res.json({ items: await Department.find({ universityId: req.params.id }).sort({ name: 1 }).lean() });
});

catalogRouter.get('/departments/:id/degrees', async (req, res) => {
  res.json({ items: await Degree.find({ departmentId: req.params.id }).sort({ name: 1 }).lean() });
});

/** Courses offered to a degree (optionally for a semester), each with its offerings (teacher + section). */
catalogRouter.get('/degrees/:id/courses', async (req, res) => {
  const { semester } = query(req, z.object({ semester: z.coerce.number().int().optional() }));
  const filter: Record<string, unknown> = { degreeId: req.params.id };
  if (semester) filter.semester = semester;
  const offerings = await Offering.find(filter).populate('teacherId', 'name title photoUrl').lean();
  const courseIds = [...new Set(offerings.map((o) => String(o.courseId)))];
  const courses = await Course.find({ _id: { $in: courseIds } }).sort({ code: 1 }).lean();
  res.json({
    items: courses.map((c) => ({
      ...c,
      offerings: offerings.filter((o) => String(o.courseId) === String(c._id)),
    })),
  });
});

catalogRouter.get('/courses/:id/offerings', async (req, res) => {
  res.json({
    items: await Offering.find({ courseId: req.params.id }).populate('teacherId', 'name title photoUrl').lean(),
  });
});

// ---- me
catalogRouter.post('/me/onboarding', requireAuth, async (req, res) => {
  const input = body(req, onboardingInput);
  const user = req.user!;
  const degree = await Degree.findById(input.degreeId).lean();
  if (!degree || String(degree.universityId) !== input.universityId || String(degree.departmentId) !== input.departmentId) {
    throw badRequest('Degree does not match the chosen university/department');
  }
  const offerings = await Offering.find({ _id: { $in: input.enrollments }, universityId: input.universityId }).lean();
  if (offerings.length !== input.enrollments.length) throw badRequest('One or more courses are invalid');
  // At most one teacher/section per course
  const perCourse = new Set(offerings.map((o) => String(o.courseId)));
  if (perCourse.size !== offerings.length) throw badRequest('Pick one teacher/section per course');

  await User.updateOne(
    { _id: user._id },
    {
      universityId: input.universityId,
      departmentId: input.departmentId,
      degreeId: input.degreeId,
      semester: input.semester,
      section: input.section,
      regNo: input.regNo,
      profile: input.profile,
      onboarded: true,
    },
  );
  await Enrollment.updateMany({ userId: user._id, offeringId: { $nin: input.enrollments } }, { active: false });
  await Enrollment.bulkWrite(
    input.enrollments.map((offeringId) => ({
      updateOne: { filter: { userId: user._id, offeringId }, update: { $set: { active: true } }, upsert: true },
    })),
  );
  void triggerPlan(String(user._id), 'onboarding');
  const fresh = await User.findById(user._id).lean<UserDoc>();
  res.json({ user: publicUser(fresh!) });
});

catalogRouter.patch('/me/profile', requireAuth, async (req, res) => {
  const profile = body(req, profileInput.partial());
  const set = Object.fromEntries(Object.entries(profile).map(([k, v]) => [`profile.${k}`, v]));
  const fresh = await User.findByIdAndUpdate(req.user!._id, { $set: set }, { returnDocument: 'after' }).lean<UserDoc>();
  void triggerPlan(String(req.user!._id), 'profile_change');
  res.json({ user: publicUser(fresh!) });
});

/** The student's enrolled offerings with course + teacher (dashboard / course grid). */
catalogRouter.get('/me/courses', requireAuth, async (req, res) => {
  const enrollments = await Enrollment.find({ userId: req.user!._id, active: true }).lean();
  const offerings = await Offering.find({ _id: { $in: enrollments.map((e) => e.offeringId) } })
    .populate('courseId', 'code title creditHours topics')
    .populate('teacherId', 'name title photoUrl')
    .lean();
  const counts = await Material.aggregate<{ _id: Types.ObjectId; n: number }>([
    {
      $match: {
        status: 'approved',
        $or: offerings.map((o) => ({ courseId: o.courseId._id ?? o.courseId, teacherId: o.teacherId._id ?? o.teacherId })),
      },
    },
    { $group: { _id: '$teacherId', n: { $sum: 1 } } },
  ]).catch(() => []);
  res.json({
    items: offerings.map((o) => ({
      ...o,
      materialCount:
        counts.find((c) => String(c._id) === String((o.teacherId as { _id: Types.ObjectId })._id))?.n ?? 0,
    })),
  });
});

// ---- offerings / teachers
catalogRouter.get('/offerings/:id', requireAuth, async (req, res) => {
  const id = objectId.parse(req.params.id);
  const off = await getOffering(id);
  await assertCanUseOffering(req.user!, off);
  const [course, teacher, university, avatar, counts] = await Promise.all([
    Course.findById(off.courseId).lean(),
    Teacher.findById(off.teacherId).lean(),
    University.findById(off.universityId).select('name slug').lean(),
    TeacherAvatar.findOne({ teacherId: off.teacherId }).select('status').lean(),
    Material.aggregate([
      { $match: { courseId: off.courseId, teacherId: off.teacherId, status: 'approved' } },
      { $group: { _id: '$kind', n: { $sum: 1 } } },
    ]),
  ]);
  res.json({
    offering: off,
    course,
    teacher,
    university,
    avatarStatus: avatar?.status ?? 'none',
    counts: Object.fromEntries(counts.map((c: { _id: string; n: number }) => [c._id, c.n])),
  });
});

catalogRouter.get('/teachers/:id', requireAuth, async (req, res) => {
  const teacher = await Teacher.findById(objectId.parse(req.params.id)).lean();
  if (!teacher) throw notFound('Teacher');
  const [offerings, avatar, pattern] = await Promise.all([
    Offering.find({ teacherId: teacher._id }).populate('courseId', 'code title').lean(),
    TeacherAvatar.findOne({ teacherId: teacher._id }).select('status').lean(),
    Material.aggregate([
      { $match: { teacherId: teacher._id, status: 'approved', kind: { $in: ['past_paper', 'quiz'] } } },
      { $group: { _id: { examType: '$examType', year: '$year' }, n: { $sum: 1 } } },
      { $sort: { '_id.year': -1 } },
    ]),
  ]);
  res.json({ teacher, offerings, avatarStatus: avatar?.status ?? 'none', paperPattern: pattern });
});
