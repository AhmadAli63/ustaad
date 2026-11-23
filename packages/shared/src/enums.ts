export const ROLES = ['student', 'teacher', 'moderator', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const MATERIAL_KINDS = ['past_paper', 'notes', 'quiz', 'assignment', 'slides'] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];

export const EXAM_TYPES = ['midterm', 'final', 'quiz', 'assignment', 'sessional'] as const;
export type ExamType = (typeof EXAM_TYPES)[number];

export const MATERIAL_STATUSES = [
  'uploaded',
  'processing',
  'pending_review',
  'approved',
  'rejected',
  'failed',
] as const;
export type MaterialStatus = (typeof MATERIAL_STATUSES)[number];

export const GOALS = ['pass', 'good_grade', 'mastery'] as const;
export type Goal = (typeof GOALS)[number];

export const LEARNING_STYLES = ['video', 'reading', 'practice', 'mixed'] as const;
export type LearningStyle = (typeof LEARNING_STYLES)[number];

export const LANGUAGES = ['en', 'roman_ur'] as const;
export type Language = (typeof LANGUAGES)[number];

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Day = (typeof DAYS)[number];

export const TUTOR_MODES = ['explain', 'solve', 'quiz', 'exam_prep'] as const;
export type TutorMode = (typeof TUTOR_MODES)[number];

export const SESSION_STATUSES = ['planned', 'done', 'missed', 'skipped'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const RESOURCE_TYPES = ['youtube_playlist', 'youtube_video', 'article', 'book'] as const;
export type ResourceType = (typeof RESOURCE_TYPES)[number];

export const AVATAR_STATUSES = ['none', 'processing', 'ready', 'withdrawn', 'failed'] as const;
export type AvatarStatus = (typeof AVATAR_STATUSES)[number];

export const LESSON_STATUSES = ['starting', 'live', 'ended', 'failed'] as const;
export type LessonStatus = (typeof LESSON_STATUSES)[number];

export const LESSON_MODES = ['avatar', 'voice_only'] as const;
export type LessonMode = (typeof LESSON_MODES)[number];

export const WORKFLOWS = ['ingest', 'plan', 'rank', 'weekly_report'] as const;
export type WorkflowName = (typeof WORKFLOWS)[number];

export const QUIZ_SOURCES = ['tutor', 'lesson', 'practice'] as const;
export type QuizSource = (typeof QUIZ_SOURCES)[number];

export const LABELS: Record<string, string> = {
  past_paper: 'Past paper',
  notes: 'Notes',
  quiz: 'Quiz',
  assignment: 'Assignment',
  slides: 'Slides',
  midterm: 'Midterm',
  final: 'Final',
  sessional: 'Sessional',
};
