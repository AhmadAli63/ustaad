import { z } from 'zod';
import {
  DAYS,
  EXAM_TYPES,
  GOALS,
  LANGUAGES,
  LEARNING_STYLES,
  MATERIAL_KINDS,
  QUIZ_SOURCES,
  RESOURCE_TYPES,
  ROLES,
  SESSION_STATUSES,
  TUTOR_MODES,
} from './enums.js';

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const signupInput = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(128),
});
export type SignupInput = z.infer<typeof signupInput>;

export const verifyInput = z.object({
  email: z.string().trim().toLowerCase().email(),
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'),
});

export const loginInput = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

export const profileInput = z.object({
  goals: z.array(z.object({ offeringId: objectId, goal: z.enum(GOALS) })).default([]),
  interests: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  weeklyHours: z.number().min(1).max(60).default(8),
  preferredDays: z.array(z.enum(DAYS)).default(['mon', 'wed', 'fri']),
  learningStyle: z.enum(LEARNING_STYLES).default('mixed'),
  language: z.enum(LANGUAGES).default('en'),
});
export type ProfileInput = z.infer<typeof profileInput>;

export const onboardingInput = z.object({
  universityId: objectId,
  departmentId: objectId,
  degreeId: objectId,
  semester: z.number().int().min(1).max(12),
  section: z.string().trim().max(40).default(''),
  regNo: z.string().trim().max(40).default(''),
  enrollments: z.array(objectId).min(1, 'Choose at least one course'),
  profile: profileInput,
});
export type OnboardingInput = z.infer<typeof onboardingInput>;

export const materialMetaInput = z
  .object({
    offeringId: objectId.optional(),
    courseId: objectId.optional(),
    teacherId: objectId.optional(),
    kind: z.enum(MATERIAL_KINDS),
    examType: z.enum(EXAM_TYPES).optional(),
    year: z.coerce.number().int().min(1990).max(2100).optional(),
    term: z.string().trim().max(40).optional(),
    title: z.string().trim().min(2).max(160),
  })
  .refine((v) => v.offeringId || (v.courseId && v.teacherId), {
    message: 'Provide offeringId, or courseId and teacherId',
  });
export type MaterialMetaInput = z.infer<typeof materialMetaInput>;

export const searchQuery = z.object({
  q: z.string().trim().min(1).max(500),
  courseId: objectId.optional(),
  teacherId: objectId.optional(),
  kind: z.enum(['question', 'note']).optional(),
  examType: z.enum(EXAM_TYPES).optional(),
  year: z.coerce.number().int().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});
export type SearchQuery = z.infer<typeof searchQuery>;

export const createThreadInput = z.object({ offeringId: objectId, mode: z.enum(TUTOR_MODES) });

export const resourceInput = z.object({
  courseId: objectId,
  url: z.string().url(),
  title: z.string().trim().min(2).max(200),
  topics: z.array(z.string().trim().min(1)).max(10).default([]),
  type: z.enum(RESOURCE_TYPES).default('youtube_video'),
});

export const resourceFeedbackInput = z.object({
  rating: z.number().int().min(1).max(5),
  completed: z.boolean().default(false),
  helpedWithTopic: z.string().trim().max(80).optional(),
});

export const sessionStatusInput = z.object({ status: z.enum(SESSION_STATUSES) });

export const quizQuestion = z.object({
  q: z.string(),
  options: z.array(z.string()).optional(),
  answer: z.string(),
  userAnswer: z.string().default(''),
  correct: z.boolean().default(false),
});
export const quizAttemptInput = z.object({
  offeringId: objectId,
  topic: z.string().optional(),
  source: z.enum(QUIZ_SOURCES),
  questions: z.array(quizQuestion).min(1).max(30),
});

export const createLessonInput = z.object({
  offeringId: objectId,
  topic: z.string().trim().min(2).max(120),
  minutes: z.union([z.literal(3), z.literal(5), z.literal(10)]).optional(),
});

export const rejectInput = z.object({ reason: z.string().trim().min(3).max(300) });

export const roleInput = z.enum(ROLES);

export const CONSENT_VERSION = 'v1';
export function consentStatement(teacherName: string, onBehalf: boolean): string {
  if (onBehalf) {
    return `${teacherName} has given me permission to upload their photo and voice for this purpose.`;
  }
  return (
    `I, ${teacherName}, confirm that this is my own face and voice, and I allow Ustaad to generate AI teaching ` +
    `lessons that use my likeness and a copy of my voice. Lessons will be labelled as AI-generated. I can withdraw ` +
    `this permission at any time, which deletes my photo, voice sample and voice copy.`
  );
}

export const VOICE_SCRIPT =
  'Studying well is less about long hours and more about steady habits. Each evening, I pick one topic, read my ' +
  'notes slowly, and try to explain the main idea out loud as if I were teaching a friend. When I get stuck, I ' +
  'write down the question and look for an example that makes it clear. Past papers help me see which ideas ' +
  'return every year, so I practise those first. I take short breaks, drink water, and keep my phone in another ' +
  'room. On weekends, I review everything from the week and test myself without looking at the answers. Small, ' +
  'regular steps like these build real understanding, and that understanding stays with me long after the exam.';
