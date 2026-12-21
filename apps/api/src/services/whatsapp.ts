import type { Types } from 'mongoose';
import { TUTOR_MODES, type TutorMode } from '@ustaad/shared';
import { llmAvailable } from '../ai/provider.js';
import { env } from '../config/env.js';
import { hashCode, safeEqual, sixDigitCode } from '../lib/auth.js';
import { AppError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import { ChatThread, Course, Enrollment, Offering, Teacher, User, WhatsappContact, type UserDoc } from '../models/index.js';
import { assertTutorQuota, generateTutorReply } from './tutor.js';

/**
 * WhatsApp tutor. The message path is WhatsApp → WAHA → Chatwoot (API inbox) → agent bot → n8n → `handleInbound`
 * here → n8n posts the reply back into Chatwoot → WAHA → WhatsApp. This module never talks to WAHA or Chatwoot
 * itself: n8n owns those calls, so the API only needs the shared INTERNAL_API_KEY.
 */

export const LINK_CODE_TTL_MS = 10 * 60 * 1000;
const MAX_LINK_ATTEMPTS = 5;
const LOCK_MS = 30 * 60 * 1000;
const MAX_REPLY_CHARS = 3500;

export type InboundMessage = {
  phone?: string | null;
  identifier?: string | null;
  name?: string | null;
  text: string;
  conversationId?: number | null;
};
export type InboundResult = { reply: string; handoff: boolean; linked: boolean };

const MODE_ALIASES: Record<string, TutorMode> = {
  explain: 'explain',
  solve: 'solve',
  quiz: 'quiz',
  exam: 'exam_prep',
  exam_prep: 'exam_prep',
  examprep: 'exam_prep',
  prep: 'exam_prep',
};
const MODE_LABEL: Record<TutorMode, string> = { explain: 'Explain', solve: 'Solve', quiz: 'Quiz me', exam_prep: 'Exam prep' };

/** Sender key: international phone digits, else Chatwoot's contact identifier (e.g. a WhatsApp LID). */
export function contactKey(m: Pick<InboundMessage, 'phone' | 'identifier'>): string | null {
  const digits = (m.phone ?? '').replace(/\D/g, '');
  if (digits.length >= 8) return digits;
  const id = (m.identifier ?? '').trim();
  if (!id) return null;
  const idDigits = id.replace(/@.*$/, '').replace(/\D/g, '');
  return /@c\.us$|@s\.whatsapp\.net$/.test(id) && idDigits.length >= 8 ? idDigits : id;
}

/** "+92 300 ***4567" for showing a linked number in the web app. */
export function maskPhone(phone?: string | null): string | null {
  const d = (phone ?? '').replace(/\D/g, '');
  if (d.length < 8) return phone ? '(linked)' : null;
  return `+${d.slice(0, 2)} ${d.slice(2, 5)} ***${d.slice(-4)}`;
}

/** Converts the tutor's Markdown to WhatsApp formatting and keeps it within one message. */
export function toWhatsApp(md: string): string {
  let t = md
    .replace(/\r\n/g, '\n')
    .replace(/^#{1,6}\s+(.+)$/gm, '*$1*')
    .replace(/\*\*(.+?)\*\*/g, '*$1*')
    .replace(/__(.+?)__/g, '_$1_')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1 ($2)')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (t.length > MAX_REPLY_CHARS) t = `${t.slice(0, MAX_REPLY_CHARS - 40).trimEnd()}…\n\n(Reply *more* to continue.)`;
  return t;
}

/** Creates a fresh one-time link code for the signed-in student. */
export async function createLinkCode(userId: Types.ObjectId) {
  const code = sixDigitCode();
  const expiresAt = new Date(Date.now() + LINK_CODE_TTL_MS);
  await User.updateOne({ _id: userId }, { waLinkCodeHash: hashCode(code), waLinkCodeExpires: expiresAt });
  return { code, expiresAt };
}

export async function linkedContact(userId: Types.ObjectId) {
  return WhatsappContact.findOne({ userId }).lean();
}

export async function unlink(userId: Types.ObjectId) {
  await WhatsappContact.updateMany({ userId }, { $unset: { userId: 1, linkedAt: 1, offeringId: 1, threadId: 1 } });
}

const HELP = [
  '*Ustaad tutor on WhatsApp*',
  'Just type your question. I answer from your teacher’s own past papers and notes.',
  '',
  '*courses*: list your courses',
  '*course 2*: switch to course 2',
  '*mode explain* / *solve* / *quiz* / *exam*: change how I help',
  '*new*: start a fresh chat',
  '*human*: talk to a person from the Ustaad team',
  '*unlink*: disconnect this number',
].join('\n');

const NOT_LINKED = [
  'Assalam o Alaikum! I’m the Ustaad tutor. 👋',
  'To use me here, connect this number to your Ustaad account:',
  '1. Open Ustaad → Dashboard → *Connect WhatsApp*',
  '2. Send the 6-digit code here (e.g. *LINK 123456*).',
].join('\n');

type CourseRow = { offeringId: Types.ObjectId; label: string };

async function myCourses(userId: Types.ObjectId): Promise<CourseRow[]> {
  const enrolments = await Enrollment.find({ userId, active: true }).sort({ createdAt: 1 }).lean();
  const offerings = await Offering.find({ _id: { $in: enrolments.map((e) => e.offeringId) } }).lean();
  const [courses, teachers] = await Promise.all([
    Course.find({ _id: { $in: offerings.map((o) => o.courseId) } }).select('code title').lean(),
    Teacher.find({ _id: { $in: offerings.map((o) => o.teacherId) } }).select('name title').lean(),
  ]);
  const byId = <T extends { _id: Types.ObjectId }>(rows: T[]) => new Map(rows.map((r) => [String(r._id), r]));
  const c = byId(courses);
  const t = byId(teachers);
  return enrolments
    .map((e) => offerings.find((o) => String(o._id) === String(e.offeringId)))
    .filter((o): o is NonNullable<typeof o> => !!o)
    .map((o) => {
      const course = c.get(String(o.courseId));
      const teacher = t.get(String(o.teacherId));
      const who = [teacher?.title, teacher?.name].filter(Boolean).join(' ');
      return { offeringId: o._id, label: `${course?.code ?? ''} ${course?.title ?? 'Course'}${who ? ` (${who})` : ''}`.trim() };
    });
}

function courseList(rows: CourseRow[], activeId?: Types.ObjectId | null) {
  if (!rows.length) return 'You are not enrolled in any course yet. Pick your courses on the Ustaad website first.';
  return [
    '*Your courses*',
    ...rows.map((r, i) => `${i + 1}. ${r.label}${activeId && String(activeId) === String(r.offeringId) ? '  ✅' : ''}`),
    '',
    'Reply *course 1*, *course 2*… to choose.',
  ].join('\n');
}

async function tryLink(contact: InstanceType<typeof WhatsappContact>, code: string, m: InboundMessage): Promise<InboundResult> {
  if (contact.lockedUntil && contact.lockedUntil.getTime() > Date.now()) {
    return { reply: 'Too many wrong codes. Please wait 30 minutes and get a new code from the website.', handoff: false, linked: false };
  }
  const hash = hashCode(code);
  const user = await User.findOne({ waLinkCodeHash: hash, waLinkCodeExpires: { $gt: new Date() } }).lean<UserDoc>();
  if (!user || !user.waLinkCodeHash || !safeEqual(user.waLinkCodeHash, hash)) {
    contact.failedLinkAttempts = (contact.failedLinkAttempts ?? 0) + 1;
    if (contact.failedLinkAttempts >= MAX_LINK_ATTEMPTS) {
      contact.lockedUntil = new Date(Date.now() + LOCK_MS);
      contact.failedLinkAttempts = 0;
    }
    await contact.save();
    return { reply: 'That code is wrong or has expired. Get a new one from Ustaad → Dashboard → Connect WhatsApp.', handoff: false, linked: false };
  }

  // one number per account: free any number this student linked before
  await WhatsappContact.updateMany({ userId: user._id, _id: { $ne: contact._id } }, { $unset: { userId: 1, linkedAt: 1, offeringId: 1, threadId: 1 } });
  await User.updateOne({ _id: user._id }, { $unset: { waLinkCodeHash: 1, waLinkCodeExpires: 1 } });
  const courses = await myCourses(user._id);
  contact.set({
    userId: user._id,
    linkedAt: new Date(),
    failedLinkAttempts: 0,
    lockedUntil: undefined,
    offeringId: courses.length === 1 ? courses[0]!.offeringId : undefined,
    threadId: undefined,
    phone: contact.phone ?? m.phone ?? undefined,
  });
  await contact.save();
  const first = user.name.split(' ')[0];
  const next =
    courses.length === 1
      ? `I’ll help you with *${courses[0]!.label}*. Ask me anything!`
      : courses.length
        ? `${courseList(courses)}`
        : 'You are not enrolled in any course yet. Pick your courses on the Ustaad website, then message me again.';
  return { reply: `✅ Connected! Welcome, ${first}.\n\n${next}\n\nSend *help* any time to see what I can do.`, handoff: false, linked: true };
}

async function threadFor(contact: InstanceType<typeof WhatsappContact>, user: UserDoc) {
  if (contact.threadId) {
    const t = await ChatThread.findOne({ _id: contact.threadId as Types.ObjectId, userId: user._id }).lean();
    if (t && String(t.offeringId) === String(contact.offeringId) && t.mode === contact.mode) return String(t._id);
  }
  const created = await ChatThread.create({ userId: user._id, offeringId: contact.offeringId!, mode: contact.mode, channel: 'whatsapp' });
  contact.threadId = created._id;
  await contact.save();
  return String(created._id);
}

/** Handles one incoming WhatsApp message and returns the reply for n8n to post back. Never throws for user errors. */
export async function handleInbound(m: InboundMessage): Promise<InboundResult> {
  const key = contactKey(m);
  if (!key) return { reply: 'Sorry, I could not read your WhatsApp number.', handoff: true, linked: false };
  const text = m.text.trim().slice(0, 4000);

  const contact =
    (await WhatsappContact.findOne({ key })) ??
    new WhatsappContact({ key, phone: (m.phone ?? '').replace(/\D/g, '') || undefined, name: m.name ?? undefined });
  if (m.conversationId) contact.lastConversationId = m.conversationId;
  if (m.name && !contact.name) contact.name = m.name;

  const linkMatch = /^(?:link\s*:?\s*)?(\d{6})$/i.exec(text.replace(/\s+/g, ' ').trim());
  if (linkMatch && !contact.userId) return tryLink(contact, linkMatch[1]!, m);

  const user = contact.userId ? await User.findById(contact.userId).lean<UserDoc>() : null;
  if (!user) {
    if (contact.isModified() || contact.isNew) await contact.save();
    if (/^(human|agent|staff)$/i.test(text)) return { reply: 'Okay, a person from the Ustaad team will reply here soon.', handoff: true, linked: false };
    return { reply: NOT_LINKED, handoff: false, linked: false };
  }

  const cmd = text.toLowerCase().replace(/\s+/g, ' ').trim();
  if (!cmd) return { reply: 'I can only read text messages for now. Please type your question.', handoff: false, linked: true };
  if (/^(help|menu|\?|commands)$/.test(cmd)) return { reply: HELP, handoff: false, linked: true };
  if (/^(human|agent|staff|person)$/.test(cmd)) {
    return { reply: 'Okay, a person from the Ustaad team will reply here soon. When they’re done, just message again to reach the tutor.', handoff: true, linked: true };
  }
  if (cmd === 'unlink') {
    await unlink(user._id);
    return { reply: 'This number is disconnected from your Ustaad account. You can connect again from the website any time.', handoff: false, linked: false };
  }
  if (/^(courses?|subjects?)$/.test(cmd)) {
    return { reply: courseList(await myCourses(user._id), contact.offeringId), handoff: false, linked: true };
  }
  const pick = /^(?:course|c|subject)\s*#?\s*(\d{1,2})$/.exec(cmd);
  if (pick) {
    const rows = await myCourses(user._id);
    const row = rows[Number(pick[1]) - 1];
    if (!row) return { reply: courseList(rows, contact.offeringId), handoff: false, linked: true };
    contact.offeringId = row.offeringId;
    contact.threadId = undefined;
    const pending = contact.pendingQuestion;
    contact.pendingQuestion = undefined;
    await contact.save();
    const intro = `📘 Now helping you with *${row.label}* (mode: ${MODE_LABEL[contact.mode as TutorMode]}).`;
    if (!pending) return { reply: `${intro} Ask away!`, handoff: false, linked: true };
    const r = await answer(contact, user, pending, key);
    return { ...r, reply: `${intro}\n\n${r.reply}` };
  }
  const modeCmd = /^mode\s+([a-z_ ]+)$/.exec(cmd);
  if (modeCmd) {
    const mode = MODE_ALIASES[modeCmd[1]!.replace(/\s+/g, '')];
    if (!mode) return { reply: `Modes: ${TUTOR_MODES.map((x) => MODE_LABEL[x]).join(', ')}. Try *mode quiz*.`, handoff: false, linked: true };
    contact.mode = mode;
    contact.threadId = undefined;
    await contact.save();
    return { reply: `Mode set to *${MODE_LABEL[mode]}*.`, handoff: false, linked: true };
  }
  if (cmd === 'new') {
    contact.threadId = undefined;
    await contact.save();
    return { reply: '🆕 Fresh chat started. What would you like to learn?', handoff: false, linked: true };
  }

  // a question for the tutor
  if (!contact.offeringId) {
    const rows = await myCourses(user._id);
    if (rows.length === 1) contact.offeringId = rows[0]!.offeringId;
    else {
      if (rows.length) contact.pendingQuestion = text;
      await contact.save();
      return { reply: `Which course is this about?\n\n${courseList(rows)}`, handoff: false, linked: true };
    }
  }
  if (!(await Enrollment.exists({ userId: user._id, offeringId: contact.offeringId, active: true }))) {
    contact.offeringId = undefined;
    contact.threadId = undefined;
    await contact.save();
    return { reply: `You are no longer enrolled in that course.\n\n${courseList(await myCourses(user._id))}`, handoff: false, linked: true };
  }
  return answer(contact, user, cmd === 'more' ? 'Please continue.' : text, key);
}

/** Asks the tutor for the contact's current course and thread. */
async function answer(contact: InstanceType<typeof WhatsappContact>, user: UserDoc, question: string, key: string): Promise<InboundResult> {
  if (!llmAvailable()) {
    await contact.save();
    return { reply: 'The AI tutor is not switched on yet. A person from the Ustaad team will reply to you here.', handoff: true, linked: true };
  }
  try {
    await assertTutorQuota(user._id);
    const threadId = await threadFor(contact, user);
    await contact.save();
    const { text } = await generateTutorReply({ user, threadId, text: question });
    return { reply: toWhatsApp(text || 'Sorry, I could not find an answer. Try asking in a different way.'), handoff: false, linked: true };
  } catch (err) {
    if (err instanceof AppError && err.status === 429) return { reply: err.message, handoff: false, linked: true };
    logger.error({ err, key: `…${key.slice(-4)}` }, 'WhatsApp tutor reply failed');
    return { reply: 'Sorry, something went wrong on my side. A person from the Ustaad team will look at your message.', handoff: true, linked: true };
  }
}

export function whatsappLink(code?: string) {
  if (!env.WHATSAPP_BOT_NUMBER) return null;
  return `https://wa.me/${env.WHATSAPP_BOT_NUMBER}${code ? `?text=${encodeURIComponent(`LINK ${code}`)}` : ''}`;
}
