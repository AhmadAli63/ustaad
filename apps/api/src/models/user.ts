import { Schema, model, type InferSchemaType, Types } from 'mongoose';
import { DAYS, GOALS, LANGUAGES, LEARNING_STYLES, ROLES } from '@ustaad/shared';

const userSchema = new Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: String,
    googleId: { type: String, index: true, sparse: true },
    emailVerified: { type: Boolean, default: false },
    verifyCodeHash: String,
    verifyCodeExpires: Date,
    verifyAttempts: { type: Number, default: 0 },
    /** One-time code the student sends on WhatsApp to link their number (hashed, 10-minute expiry). */
    waLinkCodeHash: { type: String, index: true, sparse: true },
    waLinkCodeExpires: Date,
    role: { type: String, enum: ROLES, default: 'student', index: true },
    universityId: { type: Schema.Types.ObjectId, ref: 'University', index: true },
    departmentId: { type: Schema.Types.ObjectId, ref: 'Department' },
    degreeId: { type: Schema.Types.ObjectId, ref: 'Degree' },
    semester: Number,
    section: String,
    regNo: String,
    onboarded: { type: Boolean, default: false },
    reputation: { type: Number, default: 0 },
    moderatorOfOfferingIds: { type: [Schema.Types.ObjectId], ref: 'Offering', default: [] },
    profile: {
      goals: {
        type: [{ offeringId: { type: Schema.Types.ObjectId, ref: 'Offering' }, goal: { type: String, enum: GOALS } }],
        default: [],
        _id: false,
      },
      interests: { type: [String], default: [] },
      weeklyHours: { type: Number, default: 8 },
      preferredDays: { type: [String], enum: DAYS, default: ['mon', 'wed', 'fri'] },
      learningStyle: { type: String, enum: LEARNING_STYLES, default: 'mixed' },
      language: { type: String, enum: LANGUAGES, default: 'en' },
    },
  },
  { timestamps: true },
);
export const User = model('User', userSchema);
export type UserDoc = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId };

const enrollmentSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    offeringId: { type: Schema.Types.ObjectId, ref: 'Offering', required: true, index: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
enrollmentSchema.index({ userId: 1, offeringId: 1 }, { unique: true });
export const Enrollment = model('Enrollment', enrollmentSchema);
