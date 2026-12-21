import mongoose from 'mongoose';

export * from './hierarchy.js';
export * from './user.js';
export * from './material.js';
export * from './learning.js';
export * from './lesson.js';
export * from './system.js';
export * from './whatsapp.js';

export async function syncModelIndexes() {
  for (const m of Object.values(mongoose.models)) await m.syncIndexes();
}
