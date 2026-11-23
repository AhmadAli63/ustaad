/** Idempotently creates MongoDB search indexes. Usage: `pnpm setup:indexes` */
import { connectDb, disconnectDb } from '../apps/api/src/db/connect.js';
import { ensureSearchIndexes } from '../apps/api/src/db/indexes.js';
import { syncModelIndexes } from '../apps/api/src/models/index.js';

const ok = await connectDb();
if (!ok) process.exit(1);
await syncModelIndexes();
const res = await ensureSearchIndexes({ wait: true });
console.log(res.atlasSearch ? 'Search indexes ready (vector + Atlas Search).' : 'Using $text fallback (no Atlas Search).');
await disconnectDb();
