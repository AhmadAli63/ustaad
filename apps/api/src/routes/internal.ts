import { Router } from 'express';
import { requireInternalKey } from '../middleware/auth.js';

export const internalRouter = Router();
internalRouter.use(requireInternalKey);

internalRouter.get('/ping', (_req, res) => {
  res.json({ ok: true });
});
