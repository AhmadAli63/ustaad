import mongoose from 'mongoose';
import { afterAll, beforeAll } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.INTERNAL_API_KEY = 'test-internal-key';
process.env.JWT_SECRET = 'test-jwt-secret';
process.env.N8N_BASE_URL = '';
process.env.UPLOAD_DIR = `${process.cwd()}/.uploads-test`;
for (const k of [
  'GOOGLE_GENERATIVE_AI_API_KEY',
  'OPENAI_API_KEY',
  'CLOUDINARY_CLOUD_NAME',
  'LIVEKIT_API_KEY',
  'LEMONSLICE_API_KEY',
  'CARTESIA_API_KEY',
  'RESEND_API_KEY',
  'YOUTUBE_API_KEY',
]) {
  delete process.env[k];
}
process.env.DISABLE_SCHEDULER = 'true';

const base = process.env.MONGODB_URI_TEST ?? 'mongodb://localhost:27018/ustaad_test?directConnection=true';
const workerDb = base.replace(/\/([^/?]+)(\?|$)/, (_m, db, q) => `/${db}_${process.env.VITEST_POOL_ID ?? '0'}${q}`);

beforeAll(async () => {
  const { reloadEnv } = await import('../src/config/env.js');
  reloadEnv();
  const { triggerOptions } = await import('../src/workflows/trigger.js');
  triggerOptions.inline = true;
  await mongoose.connect(workerDb, { serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.db!.dropDatabase();
  const { syncModelIndexes } = await import('../src/models/index.js');
  await syncModelIndexes();
});

afterAll(async () => {
  // background workflows (e.g. the plan build fired by onboarding) must finish before the DB goes away
  const runs = mongoose.connection.db?.collection('workflowruns');
  for (let i = 0; i < 100 && runs && (await runs.countDocuments({ status: 'running' })); i++) {
    await new Promise((r) => setTimeout(r, 100));
  }
  await new Promise((r) => setTimeout(r, 200));
  await mongoose.connection.db?.dropDatabase();
  await mongoose.disconnect();
});
