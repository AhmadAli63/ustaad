/** Idempotent demo seed. Usage: `pnpm seed` (add `--reingest` to re-run ingestion of sample material). */
import { bcrypt } from '../apps/api/src/lib/auth.js';
import { connectDb, disconnectDb } from '../apps/api/src/db/connect.js';
import { ensureSearchIndexes } from '../apps/api/src/db/indexes.js';
import { configured } from '../apps/api/src/config/env.js';
import {
  Chunk,
  Course,
  Degree,
  Department,
  Enrollment,
  Material,
  Offering,
  Resource,
  Teacher,
  University,
  User,
  syncModelIndexes,
} from '../apps/api/src/models/index.js';
import { ingestMaterial } from '../apps/api/src/workflows/ingest.js';
import { discoverResources } from '../apps/api/src/workflows/rankResources.js';
import { approveMaterial } from '../apps/api/src/routes/moderation.js';
import * as data from './seed-data.js';
import { sampleMaterials } from './sample-content.js';

const reingest = process.argv.includes('--reingest');
const days = (n: number) => new Date(Date.now() + n * 86_400_000);

async function upsert<T>(model: { findOneAndUpdate: (...a: any[]) => any }, filter: object, doc: object): Promise<T> {
  return model.findOneAndUpdate(filter, { $set: doc }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }).lean();
}

async function main() {
  if (!(await connectDb())) process.exit(1);
  await syncModelIndexes();
  await ensureSearchIndexes({ wait: false });

  const uni = await upsert<any>(University, { slug: data.university.slug }, { ...data.university, active: true });
  const dept = await upsert<any>(Department, { universityId: uni._id, slug: data.department.slug }, { ...data.department, universityId: uni._id });
  const deg = await upsert<any>(Degree, { universityId: uni._id, code: data.degree.code }, { ...data.degree, universityId: uni._id, departmentId: dept._id });

  const offerings: any[] = [];
  for (const c of data.courses) {
    const course = await upsert<any>(Course, { universityId: uni._id, code: c.code }, {
      universityId: uni._id, departmentId: dept._id, code: c.code, title: c.title,
      creditHours: c.creditHours, description: c.description, topics: c.topics,
    });
    const teacher = await upsert<any>(Teacher, { universityId: uni._id, name: c.teacher.name }, {
      universityId: uni._id, departmentId: dept._id, ...c.teacher,
    });
    const off = await upsert<any>(Offering, { courseId: course._id, teacherId: teacher._id, section: data.section }, {
      universityId: uni._id, courseId: course._id, teacherId: teacher._id, degreeId: deg._id,
      semester: data.semester, semesterLabel: data.semesterLabel, section: data.section,
      midtermDate: days(c.midtermIn), finalDate: days(c.finalIn), quizDates: c.quizzesIn.map(days),
    });
    offerings.push({ off, course, teacher });
  }

  const passwordHash = await bcrypt.hash(data.SEED_PASSWORD, 12);
  const userIds: Record<string, any> = {};
  for (const u of data.users) {
    const base: Record<string, unknown> = { name: u.name, email: u.email, role: u.role, emailVerified: true, universityId: uni._id };
    if (u.role === 'student') {
      Object.assign(base, {
        departmentId: dept._id, degreeId: deg._id, semester: data.semester, section: data.section,
        regNo: (u as { regNo?: string }).regNo, onboarded: true,
        profile: {
          goals: offerings.map((o, i) => ({ offeringId: o.off._id, goal: i === 0 ? 'good_grade' : 'pass' })),
          interests: ['web development', 'react'], weeklyHours: 10, preferredDays: ['mon', 'tue', 'thu', 'sat'],
          learningStyle: 'mixed', language: 'en',
        },
      });
    } else base.onboarded = true;
    const existing = await User.findOne({ email: u.email });
    const doc = existing
      ? await User.findByIdAndUpdate(existing._id, { $set: base }, { returnDocument: 'after' })
      : await User.create({ ...base, passwordHash });
    userIds[u.role] = doc!._id;
  }
  for (const o of offerings) {
    await Enrollment.updateOne({ userId: userIds.student, offeringId: o.off._id }, { $set: { active: true } }, { upsert: true });
  }

  // Sample (synthetic) material through the real ingestion pipeline
  if (!configured().llm || !configured().embeddings) {
    console.warn('⚠ LLM/embedding keys missing: sample material is chunked heuristically and has no embeddings (keyword search only).');
  }
  for (const s of sampleMaterials) {
    const o = offerings.find((x) => x.course.code === s.courseCode)!;
    let m = await Material.findOne({ courseId: o.course._id, title: s.title });
    if (m && !reingest && m.status === 'approved') continue;
    if (!m) {
      m = await Material.create({
        universityId: uni._id, courseId: o.course._id, teacherId: o.teacher._id, offeringId: o.off._id,
        uploadedBy: userIds.admin, kind: s.kind, examType: s.examType, year: s.year, term: s.term, title: s.title,
        mimeType: 'text/markdown', inlineText: s.text, sizeBytes: s.text.length, status: 'uploaded', sample: true,
      });
    } else {
      await Chunk.deleteMany({ materialId: m._id });
    }
    const res = await ingestMaterial(String(m._id), { skipDuplicateCheck: true });
    await approveMaterial(String(m._id), false);
    console.log(`  ✓ ${s.title} (${(res as { chunks?: number }).chunks ?? 0} chunks)`);
  }

  // Resources: placeholders unless the YouTube discovery workflow fills them in later
  const wt = offerings[0]!;
  for (const topic of data.resourceTopics) {
    const exists = await Resource.exists({ courseId: wt.course._id, topics: topic });
    if (exists) continue;
    await Resource.create({
      courseId: wt.course._id, topics: [topic], type: 'youtube_playlist', url: '',
      title: `${topic}: add link`, source: 'seed', placeholder: true,
    });
  }

  if (configured().youtube) {
    const d = await discoverResources();
    console.log(`  ✓ YouTube discovery: ${d.added} playlists from ${d.searches} searches`);
  } else console.warn('⚠ YOUTUBE_API_KEY missing: resources are placeholders marked "add link".');

  console.log('\nSeed complete.');
  console.log(`  University: ${uni.name}`);
  console.log(`  Users (password ${data.SEED_PASSWORD}): ${data.users.map((u) => u.email).join(', ')}`);
  await disconnectDb();
}

main().catch(async (err) => {
  console.error(err);
  await disconnectDb();
  process.exit(1);
});
