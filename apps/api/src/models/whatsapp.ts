import { Schema, model, type InferSchemaType, Types } from 'mongoose';
import { TUTOR_MODES } from '@ustaad/shared';

/**
 * One row per WhatsApp sender (reached through WAHA → Chatwoot → n8n). Holds the link to a Ustaad account and the
 * student's WhatsApp tutor state: which course they're asking about, the tutor thread and the mode.
 */
const whatsappContactSchema = new Schema(
  {
    /** Normalized sender key: phone digits (e.g. 923001234567), or Chatwoot's contact identifier when no phone. */
    key: { type: String, required: true, unique: true },
    phone: String,
    name: String,
    userId: { type: Schema.Types.ObjectId, ref: 'User', index: true, sparse: true },
    linkedAt: Date,
    offeringId: { type: Schema.Types.ObjectId, ref: 'Offering' },
    threadId: { type: Schema.Types.ObjectId, ref: 'ChatThread' },
    mode: { type: String, enum: TUTOR_MODES, default: 'explain' },
    /** A question asked before a course was chosen; answered right after the student picks one. */
    pendingQuestion: String,
    failedLinkAttempts: { type: Number, default: 0 },
    lockedUntil: Date,
    lastConversationId: Number,
  },
  { timestamps: true },
);
export const WhatsappContact = model('WhatsappContact', whatsappContactSchema);
export type WhatsappContactDoc = InferSchemaType<typeof whatsappContactSchema> & { _id: Types.ObjectId };
