import { Router } from 'express';
import type { Model } from 'mongoose';
import { z } from 'zod';
import { objectId, ROLES, WORKFLOWS } from '@ustaad/shared';
import { notFound } from '../lib/errors.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { body, query } from '../middleware/validate.js';
import {
  Course,
  Degree,
  Department,
  Lesson,
  Offering,
  Teacher,
  University,
  User,
  WorkflowRun,
} from '../models/index.js';

export const adminRouter = Router();
adminRouter.use('/admin', requireAuth, requireRole('admin'));

const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9-]+$/, 'lowercase letters, digits and dashes');
const date = z.coerce.date().optional().nullable();

const schemas = {
  universities: z.object({
    name: z.string().trim().min(2),
    slug,
    emailDomains: z.array(z.string().trim().toLowerCase()).default([]),
    city: z.string().trim().default(''),
    logoUrl: z.string().url().optional(),
    active: z.boolean().default(true),
  }),
  departments: z.object({ universityId: objectId, name: z.string().trim().min(2), slug }),
  degrees: z.object({
    universityId: objectId,
    departmentId: objectId,
    name: z.string().trim().min(2),
    code: z.string().trim().min(2),
    totalSemesters: z.number().int().min(1).max(12).default(8),
  }),
  courses: z.object({
    universityId: objectId,
    departmentId: objectId,
    code: z.string().trim().min(2),
    title: z.string().trim().min(2),
    creditHours: z.number().int().min(0).max(6).default(3),
    description: z.string().default(''),
    topics: z.array(z.string().trim().min(1)).default([]),
  }),
  teachers: z.object({
    universityId: objectId,
    departmentId: objectId,
    name: z.string().trim().min(2),
    title: z.string().trim().default(''),
    email: z.string().email().optional(),
    photoUrl: z.string().url().optional(),
    bio: z.string().optional(),
    userId: objectId.optional(),
  }),
  offerings: z.object({
    universityId: objectId,
    courseId: objectId,
    teacherId: objectId,
    degreeId: objectId,
    semester: z.number().int().min(1).max(12).optional(),
    semesterLabel: z.string().trim().min(2),
    section: z.string().trim().default(''),
    midtermDate: date,
    finalDate: date,
    quizDates: z.array(z.coerce.date()).default([]),
  }),
} as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- heterogeneous models behind one CRUD factory
const models: Record<keyof typeof schemas, Model<any>> = {
  universities: University,
  departments: Department,
  degrees: Degree,
  courses: Course,
  teachers: Teacher,
  offerings: Offering,
};

for (const [name, schema] of Object.entries(schemas) as [keyof typeof schemas, z.ZodObject][]) {
  const M = models[name];
  const filterKeys = ['universityId', 'departmentId', 'courseId', 'teacherId', 'degreeId'];

  adminRouter.get(`/admin/${name}`, async (req, res) => {
    const filter = Object.fromEntries(
      filterKeys.filter((k) => typeof req.query[k] === 'string').map((k) => [k, objectId.parse(req.query[k])]),
    );
    res.json({ items: await M.find(filter).sort({ createdAt: -1 }).limit(500).lean() });
  });
  adminRouter.get(`/admin/${name}/:id`, async (req, res) => {
    const doc = await M.findById(objectId.parse(req.params.id)).lean();
    if (!doc) throw notFound();
    res.json({ item: doc });
  });
  adminRouter.post(`/admin/${name}`, async (req, res) => {
    const doc = await M.create(body(req, schema));
    res.status(201).json({ item: doc.toObject() });
  });
  adminRouter.patch(`/admin/${name}/:id`, async (req, res) => {
    const doc = await M.findByIdAndUpdate(objectId.parse(req.params.id), body(req, schema.partial()), {
      returnDocument: 'after',
      runValidators: true,
    }).lean();
    if (!doc) throw notFound();
    res.json({ item: doc });
  });
  adminRouter.delete(`/admin/${name}/:id`, async (req, res) => {
    const doc = await M.findByIdAndDelete(objectId.parse(req.params.id)).lean();
    if (!doc) throw notFound();
    res.json({ ok: true });
  });
}

adminRouter.get('/admin/users', async (req, res) => {
  const { q } = query(req, z.object({ q: z.string().optional() }));
  const filter = q ? { $or: [{ email: new RegExp(escape(q), 'i') }, { name: new RegExp(escape(q), 'i') }] } : {};
  res.json({
    items: await User.find(filter)
      .select('name email role emailVerified universityId moderatorOfOfferingIds reputation createdAt')
      .sort({ createdAt: -1 })
      .limit(200)
      .lean(),
  });
});

adminRouter.patch('/admin/users/:id', async (req, res) => {
  const input = body(
    req,
    z.object({ role: z.enum(ROLES).optional(), moderatorOfOfferingIds: z.array(objectId).optional() }),
  );
  const doc = await User.findByIdAndUpdate(objectId.parse(req.params.id), input, { returnDocument: 'after' })
    .select('name email role moderatorOfOfferingIds')
    .lean();
  if (!doc) throw notFound('User');
  res.json({ item: doc });
});

adminRouter.get('/admin/workflow-runs', async (req, res) => {
  const { workflow } = query(req, z.object({ workflow: z.enum(WORKFLOWS).optional() }));
  res.json({
    items: await WorkflowRun.find(workflow ? { workflow } : {})
      .select('-output')
      .sort({ startedAt: -1 })
      .limit(100)
      .lean(),
  });
});

adminRouter.get('/admin/usage', async (_req, res) => {
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const [agg] = await Lesson.aggregate<{ minutes: number; lessons: number }>([
    { $match: { createdAt: { $gte: monthStart } } },
    { $group: { _id: null, minutes: { $sum: { $ifNull: ['$minutes', 0] } }, lessons: { $sum: 1 } } },
  ]);
  res.json({ monthStart, lessonMinutes: Math.round(agg?.minutes ?? 0), lessons: agg?.lessons ?? 0, freeMinutes: 1000 });
});

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
