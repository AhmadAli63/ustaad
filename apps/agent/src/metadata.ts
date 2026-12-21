import { z } from 'zod';

/** Dispatch metadata set by the API's token (RoomAgentDispatch.metadata). */
export const jobMetadataSchema = z.object({
  lessonId: z.string().regex(/^[a-f\d]{24}$/i),
  topic: z.string().min(1).max(200),
  studentName: z.string().default('student'),
  semester: z.number().int().nullable().optional(),
  mode: z.enum(['avatar', 'voice_only']).default('avatar'),
});
export type JobMetadata = z.infer<typeof jobMetadataSchema>;

export function parseJobMetadata(raw: string | undefined | null): JobMetadata {
  let json: unknown;
  try {
    json = JSON.parse(raw || '{}');
  } catch {
    throw new Error('Job metadata is not valid JSON');
  }
  const r = jobMetadataSchema.safeParse(json);
  if (!r.success) throw new Error(`Invalid job metadata: ${r.error.issues.map((i) => i.path.join('.') + ' ' + i.message).join('; ')}`);
  return r.data;
}

/** Shape of GET /internal/lessons/:id/context. */
export type LessonContext = {
  lessonId: string;
  courseId: string;
  teacherId: string;
  mode: 'avatar' | 'voice_only';
  /** 'starting' | 'live' for a real lesson; anything else means it already ended (stale dispatch) */
  status?: string;
  topic: string;
  maxMinutes: number;
  teacher: { name: string; title: string };
  avatar: {
    status: string;
    photoUrl: string | null;
    provider: 'anam' | 'lemonslice' | null;
    anamAvatarId: string | null;
    voiceProvider: 'elevenlabs' | 'fishaudio' | 'cartesia' | null;
    voiceId: string | null;
    /** Zero-shot cloning: the teacher's consented sample (short-lived signed URL) + its transcript, sent to Fish Audio. */
    voiceReference?: { audioUrl: string; text: string } | null;
  };
  course: { code: string; title: string; topics: string[] };
  university: string;
  student: { name: string; semester: number | null; language: string };
  ragChunks: { sourceLabel: string; text: string; kind: string; year: number | null }[];
  topicFrequency: { topic: string; count: number; years: number[] }[];
};
