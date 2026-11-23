import { Schema, model, type InferSchemaType, Types } from 'mongoose';
import { EXAM_TYPES, MATERIAL_KINDS, MATERIAL_STATUSES } from '@ustaad/shared';

const id = (name: string, required = true) => ({ type: Schema.Types.ObjectId, ref: name, required, index: true });

const materialSchema = new Schema(
  {
    universityId: id('University'),
    courseId: id('Course'),
    teacherId: id('Teacher'),
    offeringId: id('Offering', false),
    uploadedBy: id('User'),
    kind: { type: String, enum: MATERIAL_KINDS, required: true, index: true },
    examType: { type: String, enum: EXAM_TYPES, index: true },
    year: { type: Number, index: true },
    term: String,
    title: { type: String, required: true },
    fileUrl: { type: String, default: '' },
    filePublicId: { type: String, default: '' },
    fileResourceType: { type: String, default: 'raw' },
    mimeType: { type: String, required: true },
    sizeBytes: Number,
    pages: Number,
    status: { type: String, enum: MATERIAL_STATUSES, default: 'uploaded', index: true },
    aiSummary: String,
    aiClassification: Schema.Types.Mixed,
    flags: { type: [String], default: [] },
    topics: { type: [String], default: [] },
    duplicateOf: { type: Schema.Types.ObjectId, ref: 'Material' },
    rejectReason: String,
    error: String,
    extractedTextPreview: String,
    /** Inline text content for seeded/synthetic material or when no file storage is configured. */
    inlineText: { type: String, select: false },
    sample: { type: Boolean, default: false },
  },
  { timestamps: true },
);
export const Material = model('Material', materialSchema);
export type MaterialDoc = InferSchemaType<typeof materialSchema> & { _id: Types.ObjectId };

const chunkSchema = new Schema(
  {
    materialId: id('Material'),
    universityId: id('University'),
    courseId: id('Course'),
    teacherId: id('Teacher'),
    kind: { type: String, enum: ['question', 'note'], required: true, index: true },
    examType: { type: String, enum: EXAM_TYPES },
    year: Number,
    status: { type: String, enum: MATERIAL_STATUSES, required: true, index: true },
    text: { type: String, required: true },
    questionNumber: String,
    marks: Number,
    topics: { type: [String], default: [] },
    embedding: { type: [Number], default: undefined, select: false },
    sourceLabel: { type: String, required: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true },
);
chunkSchema.index({ courseId: 1, teacherId: 1, kind: 1, status: 1 });
// Classic text index: keyword fallback when Atlas Search ($search) is unavailable.
chunkSchema.index({ text: 'text', topics: 'text' }, { name: 'chunk_text_classic' });
export const Chunk = model('Chunk', chunkSchema);
export type ChunkDoc = InferSchemaType<typeof chunkSchema> & { _id: Types.ObjectId };
