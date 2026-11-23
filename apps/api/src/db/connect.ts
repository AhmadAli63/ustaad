import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';

mongoose.set('strictQuery', true);

export async function connectDb(uri = env.MONGODB_URI): Promise<boolean> {
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
    logger.info('MongoDB connected');
    return true;
  } catch (err) {
    logger.error({ err }, 'MongoDB connection failed; API will run but data routes will error until it is up');
    return false;
  }
}

export function dbReady(): boolean {
  return mongoose.connection.readyState === 1;
}

export async function disconnectDb() {
  await mongoose.disconnect();
}
