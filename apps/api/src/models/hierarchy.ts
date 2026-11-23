import { Schema, model, type InferSchemaType, Types } from 'mongoose';

const opts = { timestamps: true } as const;
const ref = (name: string, required = true) => ({ type: Schema.Types.ObjectId, ref: name, required, index: true });

const universitySchema = new Schema(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true, unique: true },
    emailDomains: { type: [String], default: [] },
    city: { type: String, default: '' },
    logoUrl: String,
    active: { type: Boolean, default: true, index: true },
  },
  opts,
);
export const University = model('University', universitySchema);

const departmentSchema = new Schema(
  { universityId: ref('University'), name: { type: String, required: true }, slug: { type: String, required: true } },
  opts,
);
departmentSchema.index({ universityId: 1, slug: 1 }, { unique: true });
export const Department = model('Department', departmentSchema);

const degreeSchema = new Schema(
  {
    universityId: ref('University'),
    departmentId: ref('Department'),
    name: { type: String, required: true },
    code: { type: String, required: true },
    totalSemesters: { type: Number, default: 8 },
  },
  opts,
);
export const Degree = model('Degree', degreeSchema);

const courseSchema = new Schema(
  {
    universityId: ref('University'),
    departmentId: ref('Department'),
    code: { type: String, required: true, index: true },
    title: { type: String, required: true },
    creditHours: { type: Number, default: 3 },
    description: { type: String, default: '' },
    topics: { type: [String], default: [] },
  },
  opts,
);
courseSchema.index({ universityId: 1, code: 1 }, { unique: true });
export const Course = model('Course', courseSchema);

const teacherSchema = new Schema(
  {
    universityId: ref('University'),
    departmentId: ref('Department'),
    name: { type: String, required: true },
    title: { type: String, default: '' },
    email: String,
    photoUrl: String,
    bio: String,
    userId: { type: Schema.Types.ObjectId, ref: 'User', index: true, sparse: true },
  },
  opts,
);
export const Teacher = model('Teacher', teacherSchema);

const offeringSchema = new Schema(
  {
    universityId: ref('University'),
    courseId: ref('Course'),
    teacherId: ref('Teacher'),
    degreeId: ref('Degree'),
    semester: { type: Number, index: true }, // degree semester number this offering belongs to (filter for /degrees/:id/courses)
    semesterLabel: { type: String, required: true },
    section: { type: String, default: '' },
    midtermDate: Date,
    finalDate: Date,
    quizDates: { type: [Date], default: [] },
  },
  opts,
);
export const Offering = model('Offering', offeringSchema);

export type UniversityDoc = InferSchemaType<typeof universitySchema> & { _id: Types.ObjectId };
export type CourseDoc = InferSchemaType<typeof courseSchema> & { _id: Types.ObjectId };
export type TeacherDoc = InferSchemaType<typeof teacherSchema> & { _id: Types.ObjectId };
export type OfferingDoc = InferSchemaType<typeof offeringSchema> & { _id: Types.ObjectId };
