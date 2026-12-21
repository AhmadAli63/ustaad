import { Router } from 'express';
import { configured, env } from '../config/env.js';
import { notConfigured } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { createLinkCode, linkedContact, maskPhone, unlink, whatsappLink } from '../services/whatsapp.js';

/** Student-facing: connect a WhatsApp number to the account so the tutor works over WhatsApp. */
export const whatsappRouter = Router();

whatsappRouter.get('/whatsapp', requireAuth, async (req, res) => {
  const c = await linkedContact(req.user!._id);
  res.json({
    enabled: configured().whatsapp,
    botNumber: env.WHATSAPP_BOT_NUMBER ? `+${env.WHATSAPP_BOT_NUMBER}` : null,
    chatLink: whatsappLink(),
    linked: !!c,
    phone: c ? maskPhone(c.phone ?? c.key) : null,
    linkedAt: c?.linkedAt ?? null,
  });
});

whatsappRouter.post('/whatsapp/link-code', authLimiter, requireAuth, async (req, res) => {
  if (!configured().whatsapp) throw notConfigured('whatsapp');
  const { code, expiresAt } = await createLinkCode(req.user!._id);
  res.status(201).json({ code, expiresAt, chatLink: whatsappLink(code), botNumber: `+${env.WHATSAPP_BOT_NUMBER}` });
});

whatsappRouter.delete('/whatsapp', requireAuth, async (req, res) => {
  await unlink(req.user!._id);
  res.json({ ok: true });
});
