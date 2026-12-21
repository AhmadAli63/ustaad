import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { healthRouter } from './routes/health.js';
import { loadUser } from './middleware/auth.js';
import { generalLimiter } from './middleware/rateLimit.js';
import { authRouter } from './routes/auth.js';
import { catalogRouter } from './routes/catalog.js';
import { materialsRouter } from './routes/materials.js';
import { moderationRouter } from './routes/moderation.js';
import { adminRouter } from './routes/admin.js';
import { notificationsRouter } from './routes/notifications.js';
import { internalRouter } from './routes/internal.js';
import { searchRouter } from './routes/search.js';
import { tutorRouter } from './routes/tutor.js';
import { lessonsRouter } from './routes/lessons.js';
import { avatarRouter } from './routes/avatar.js';
import { planRouter } from './routes/plan.js';
import { whatsappRouter } from './routes/whatsapp.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: env.WEB_URL.split(',').map((s) => s.trim()), credentials: true }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  if (env.NODE_ENV !== 'test') app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/api/health' } }));

  app.use('/api', healthRouter);
  app.use('/api', generalLimiter, loadUser);
  app.use('/api/auth', authRouter);
  app.use('/api', catalogRouter, materialsRouter, moderationRouter, adminRouter, notificationsRouter, searchRouter, tutorRouter, lessonsRouter, avatarRouter, planRouter, whatsappRouter);

  app.use('/internal', express.json({ limit: '2mb' }), internalRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
