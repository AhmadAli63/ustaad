import { Schema, model } from 'mongoose';
import { QUIZ_SOURCES, RESOURCE_TYPES, SESSION_STATUSES, TUTOR_MODES } from '@ustaad/shared';

const id = (name: string, required = true) => ({ type: Schema.Types.ObjectId, ref: name, required, index: true });

const resourceSchema = new Schema(
  {
    courseId: id('Course'),
    topics: { type: [String], default: [], index: true },
    type: { type: String, enum: RESOURCE_TYPES, required: true },
    url: { type: String, default: '' },
    title: { type: String, required: true },
    channel: String,
    itemCount: Number,
    durationMinutes: Number,
    thumbnailUrl: String,
    addedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    source: { type: String, enum: ['youtube_api', 'user', 'seed'], default: 'user' },
    placeholder: { type: Boolean, default: false },
    stats: {
      ratingsCount: { type: Number, default: 0 },
      ratingAvg: { type: Number, default: 0 },
      completions: { type: Number, default: 0 },
      starts: { type: Number, default: 0 },
      quizUplift: { type: Number, default: 0 },
    },
    score: { type: Number, default: 0, index: true },
    rankUpdatedAt: Date,
  },
  { timestamps: true },
);
resourceSchema.index({ courseId: 1, url: 1 });
export const Resource = model('Resource', resourceSchema);

const resourceFeedbackSchema = new Schema(
  {
    resourceId: id('Resource'),
    userId: id('User'),
    rating: { type: Number, min: 1, max: 5 },
    completed: { type: Boolean, default: false },
    helpedWithTopic: String,
  },
  { timestamps: true },
);
resourceFeedbackSchema.index({ resourceId: 1, userId: 1 }, { unique: true });
export const ResourceFeedback = model('ResourceFeedback', resourceFeedbackSchema);

const sessionSchema = new Schema({
  offeringId: { type: Schema.Types.ObjectId, ref: 'Offering', required: true },
  topic: { type: String, required: true },
  day: { type: Date, required: true },
  startTime: String,
  minutes: { type: Number, required: true },
  resourceIds: { type: [Schema.Types.ObjectId], ref: 'Resource', default: [] },
  materialIds: { type: [Schema.Types.ObjectId], ref: 'Material', default: [] },
  reason: String,
  status: { type: String, enum: SESSION_STATUSES, default: 'planned' },
});

const studyPlanSchema = new Schema(
  {
    userId: id('User'),
    weekStart: { type: Date, required: true, index: true },
    generatedBy: { type: String, default: 'ai' },
    reason: { type: String, enum: ['onboarding', 'profile_change', 'rebalance', 'manual'], required: true },
    sessions: { type: [sessionSchema], default: [] },
  },
  { timestamps: true },
);
studyPlanSchema.index({ userId: 1, weekStart: 1 }, { unique: true });
export const StudyPlan = model('StudyPlan', studyPlanSchema);

const quizAttemptSchema = new Schema(
  {
    userId: id('User'),
    offeringId: id('Offering'),
    topic: String,
    source: { type: String, enum: QUIZ_SOURCES, required: true },
    questions: {
      type: [
        {
          q: String,
          options: { type: [String], default: undefined },
          answer: String,
          userAnswer: String,
          correct: Boolean,
          _id: false,
        },
      ],
      default: [],
    },
    score: { type: Number, min: 0, max: 100, required: true },
  },
  { timestamps: true },
);
export const QuizAttempt = model('QuizAttempt', quizAttemptSchema);

const chatThreadSchema = new Schema(
  {
    userId: id('User'),
    offeringId: id('Offering'),
    mode: { type: String, enum: TUTOR_MODES, required: true },
    title: { type: String, default: 'New chat' },
    channel: { type: String, enum: ['web', 'whatsapp'], default: 'web' },
  },
  { timestamps: true },
);
export const ChatThread = model('ChatThread', chatThreadSchema);

const chatMessageSchema = new Schema(
  {
    threadId: id('ChatThread'),
    userId: id('User'),
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, default: '' },
    parts: { type: Schema.Types.Mixed },
    citations: {
      type: [
        {
          chunkId: { type: Schema.Types.ObjectId, ref: 'Chunk' },
          sourceLabel: String,
          materialId: { type: Schema.Types.ObjectId, ref: 'Material' },
          _id: false,
        },
      ],
      default: [],
    },
  },
  { timestamps: true },
);
export const ChatMessage = model('ChatMessage', chatMessageSchema);
