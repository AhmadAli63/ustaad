export type Me = {
  id: string;
  name: string;
  email: string;
  role: 'student' | 'teacher' | 'moderator' | 'admin';
  emailVerified: boolean;
  onboarded: boolean;
  universityId: string | null;
  semester: number | null;
  section: string | null;
  regNo: string | null;
  reputation: number;
  profile?: {
    goals: { offeringId: string; goal: string }[];
    interests: string[];
    weeklyHours: number;
    preferredDays: string[];
    learningStyle: string;
    language: string;
  };
};

export type Named = { _id: string; name: string };
export type TeacherRef = { _id: string; name: string; title?: string; photoUrl?: string };
export type CourseRef = { _id: string; code: string; title: string; topics?: string[]; creditHours?: number };
export type Offering = {
  _id: string;
  courseId: CourseRef;
  teacherId: TeacherRef;
  section: string;
  semesterLabel: string;
  midtermDate?: string;
  finalDate?: string;
  quizDates?: string[];
  materialCount?: number;
};

export type Material = {
  _id: string;
  title: string;
  kind: string;
  examType?: string;
  year?: number;
  term?: string;
  status: string;
  mimeType: string;
  topics: string[];
  aiSummary?: string;
  sample?: boolean;
  createdAt: string;
  rejectReason?: string;
  error?: string;
  flags?: string[];
};

export type Notification = { _id: string; title: string; body: string; link?: string; read: boolean; createdAt: string };

export function teacherName(t?: { title?: string; name?: string } | null) {
  return t ? [t.title, t.name].filter(Boolean).join(' ') : '';
}
