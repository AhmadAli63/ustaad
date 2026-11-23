import { Schema, model } from 'mongoose';
import { WORKFLOWS } from '@ustaad/shared';

const notificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, required: true },
    title: { type: String, required: true },
    body: { type: String, default: '' },
    link: String,
    read: { type: Boolean, default: false, index: true },
  },
  { timestamps: true },
);
export const Notification = model('Notification', notificationSchema);

const workflowRunSchema = new Schema(
  {
    workflow: { type: String, enum: WORKFLOWS, required: true, index: true },
    trigger: { type: String, enum: ['n8n', 'cron', 'manual'], required: true },
    status: { type: String, enum: ['running', 'ok', 'error'], default: 'running', index: true },
    key: { type: String, index: true },
    input: Schema.Types.Mixed,
    output: Schema.Types.Mixed,
    error: String,
    startedAt: { type: Date, default: () => new Date() },
    finishedAt: Date,
  },
  { timestamps: true },
);
export const WorkflowRun = model('WorkflowRun', workflowRunSchema);

/** Tiny key/value store for admin settings and per-day counters. */
const settingSchema = new Schema({ key: { type: String, unique: true }, value: Schema.Types.Mixed }, { timestamps: true });
export const Setting = model('Setting', settingSchema);
