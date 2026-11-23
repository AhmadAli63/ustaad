import type { Types } from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { bcrypt } from '../src/lib/auth.js';
import { Course, Degree, Department, Enrollment, Offering, Teacher, University, User } from '../src/models/index.js';

export const app = createApp();

export async function makeWorld() {
  const uni = await University.create({ name: 'Test U', slug: `test-u-${Date.now()}`, emailDomains: ['test.edu'] });
  const dept = await Department.create({ universityId: uni._id, name: 'CS', slug: 'cs' });
  const degree = await Degree.create({ universityId: uni._id, departmentId: dept._id, name: 'BSE', code: 'BSE' });
  const course = await Course.create({
    universityId: uni._id,
    departmentId: dept._id,
    code: `CSC${Math.floor(Math.random() * 900 + 100)}`,
    title: 'Web Technologies',
    topics: ['REST APIs', 'HTTP'],
  });
  const teacher = await Teacher.create({ universityId: uni._id, departmentId: dept._id, name: 'Rana Ajmal', title: 'Sir' });
  const offering = await Offering.create({
    universityId: uni._id,
    courseId: course._id,
    teacherId: teacher._id,
    degreeId: degree._id,
    semester: 5,
    semesterLabel: 'Fall 2026',
    section: 'A',
  });
  return { uni, dept, degree, course, teacher, offering };
}

export async function makeUser(
  role: 'student' | 'teacher' | 'moderator' | 'admin',
  universityId: unknown,
  extra: Record<string, unknown> = {},
) {
  const email = `${role}-${Math.random().toString(36).slice(2)}@test.edu`;
  const doc: Record<string, unknown> = {
    name: `${role} user`,
    email,
    role,
    emailVerified: true,
    onboarded: true,
    universityId,
    passwordHash: await bcrypt.hash('Password123!', 4),
    ...extra,
  };
  const user = (await User.create(doc)) as unknown as InstanceType<typeof User>;
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email, password: 'Password123!' }).expect(200);
  return { user, agent };
}

export async function enroll(userId: Types.ObjectId, offeringId: Types.ObjectId) {
  await Enrollment.create({ userId, offeringId, active: true });
}
