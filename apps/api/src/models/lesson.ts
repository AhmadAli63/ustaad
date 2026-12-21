import { Schema, model, type InferSchemaType, Types } from 'mongoose';
import { AVATAR_STATUSES, LESSON_MODES, LESSON_STATUSES } from '@ustaad/shared';

const teacherAvatarSchema = new Schema(
  {
    teacherId: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true, unique: true },
    status: { type: String, enum: AVATAR_STATUSES, default: 'none' },
    statusReason: String,
    photoUrl: String,
    photoPublicId: String,
    voiceSampleUrl: String,
    voiceSamplePublicId: String,
    cartesiaVoiceId: String, // legacy (pre voice-provider switch)
    voiceProvider: { type: String, enum: ['elevenlabs', 'fishaudio', 'cartesia'] },
    voiceId: String,
    /** voice created outside Ustaad (pasted ID): never deleted by Ustaad */
    voiceExternal: { type: Boolean, default: undefined },
    /** no cloned voice: the consented sample is sent to Fish Audio as a reference clip (zero-shot, free API) */
    voiceReference: { type: Boolean, default: undefined },
    voiceReferenceText: String,
    avatarProvider: { type: String, enum: ['anam', 'lemonslice'] },
    anamAvatarId: String,
    consent: {
      given: { type: Boolean, default: false },
      givenByUserId: { type: Schema.Types.ObjectId, ref: 'User' },
      onBehalf: { type: Boolean, default: false },
      statementVersion: String,
      statementText: String,
      at: Date,
      ip: String,
    },
    withdrawnAt: Date,
  },
  { timestamps: true },
);
export const TeacherAvatar = model('TeacherAvatar', teacherAvatarSchema);
export type TeacherAvatarDoc = InferSchemaType<typeof teacherAvatarSchema> & { _id: Types.ObjectId };

const lessonSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    teacherId: { type: Schema.Types.ObjectId, ref: 'Teacher', required: true, index: true },
    offeringId: { type: Schema.Types.ObjectId, ref: 'Offering', required: true, index: true },
    topic: { type: String, required: true },
    roomName: { type: String, required: true, unique: true },
    status: { type: String, enum: LESSON_STATUSES, default: 'starting', index: true },
    mode: { type: String, enum: LESSON_MODES, required: true },
    maxMinutes: { type: Number, default: 10 },
    startedAt: Date,
    endedAt: Date,
    minutes: Number,
    board: { type: [{ title: String, points: [String], at: Date, _id: false }], default: [] },
    transcript: {
      type: [{ role: { type: String, enum: ['teacher', 'student'] }, text: String, at: Date, _id: false }],
      default: [],
    },
    summary: String,
    nextTopics: { type: [String], default: [] },
    quiz: { type: Schema.Types.ObjectId, ref: 'QuizAttempt' },
    quizResult: { correct: Number, total: Number },
    endReason: String,
  },
  { timestamps: true },
);
export const Lesson = model('Lesson', lessonSchema);
export type LessonDoc = InferSchemaType<typeof lessonSchema> & { _id: Types.ObjectId };
