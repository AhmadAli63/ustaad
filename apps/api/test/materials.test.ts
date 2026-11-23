import { describe, expect, it } from 'vitest';
import { enroll, makeUser, makeWorld } from './helpers.js';

import { Material, User } from '../src/models/index.js';

const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

describe('materials upload + moderation', () => {
  it('rejects unsupported types, missing files and non-enrolled students', async () => {
    const { uni, offering } = await makeWorld();
    const { agent } = await makeUser('student', uni._id);

    const noFile = await agent.post('/api/materials').field('offeringId', String(offering._id)).field('kind', 'notes').field('title', 'x notes');
    expect(noFile.status).toBe(400);

    const notEnrolled = await agent
      .post('/api/materials')
      .field('offeringId', String(offering._id))
      .field('kind', 'past_paper')
      .field('title', 'Midterm 2024')
      .attach('file', pdf, { filename: 'mid.pdf', contentType: 'application/pdf' });
    expect(notEnrolled.status).toBe(403);
  });

  it('rejects an exe and enforces metadata', async () => {
    const { uni, offering } = await makeWorld();
    const { user, agent } = await makeUser('student', uni._id);
    await enroll(user._id, offering._id);
    const exe = await agent
      .post('/api/materials')
      .field('offeringId', String(offering._id))
      .field('kind', 'notes')
      .field('title', 'virus')
      .attach('file', Buffer.from('MZ'), { filename: 'a.exe', contentType: 'application/x-msdownload' });
    expect(exe.status).toBe(400);
    expect(exe.body.error.code).toBe('unsupported_type');

    const badKind = await agent
      .post('/api/materials')
      .field('offeringId', String(offering._id))
      .field('kind', 'meme')
      .field('title', 'thing')
      .attach('file', pdf, { filename: 'a.pdf', contentType: 'application/pdf' });
    expect(badKind.status).toBe(400);
  });

  it('upload → pending review → moderator approves → listed in Materials, uploader +10 rep', async () => {
    const { uni, offering } = await makeWorld();
    const { user, agent } = await makeUser('student', uni._id);
    await enroll(user._id, offering._id);
    const { agent: mod } = await makeUser('moderator', uni._id);

    const up = await agent
      .post('/api/materials')
      .field('offeringId', String(offering._id))
      .field('kind', 'notes')
      .field('title', 'Lecture notes week 1')
      .attach('file', Buffer.from('# Notes\nREST uses HTTP methods on resources.'), {
        filename: 'notes.md',
        contentType: 'text/markdown',
      });
    expect(up.status).toBe(201);
    const id = up.body.material._id;
    expect((await Material.findById(id))!.status).toBe('pending_review');

    const before = await agent.get(`/api/offerings/${offering._id}/materials`);
    expect(before.body.items).toHaveLength(0);

    const queue = await mod.get('/api/moderation/queue');
    expect(queue.body.items.map((i: { _id: string }) => i._id)).toContain(id);

    expect((await mod.post(`/api/moderation/materials/${id}/approve`)).status).toBe(200);
    const after = await agent.get(`/api/offerings/${offering._id}/materials`);
    expect(after.body.items.map((i: { _id: string }) => i._id)).toContain(id);
    expect((await User.findById(user._id))!.reputation).toBe(10);

    const file = await agent.get(`/api/materials/${id}/file`);
    expect(file.status).toBe(200);
    expect(file.text).toContain('REST uses HTTP');
  });

  it('moderator can reject with reason', async () => {
    const { uni, offering } = await makeWorld();
    const { user, agent } = await makeUser('student', uni._id);
    await enroll(user._id, offering._id);
    const { agent: mod } = await makeUser('moderator', uni._id);
    const up = await agent
      .post('/api/materials')
      .field('offeringId', String(offering._id))
      .field('kind', 'notes')
      .field('title', 'Blurry stuff')
      .attach('file', Buffer.from('hello'), { filename: 'n.txt', contentType: 'text/plain' });
    const rej = await mod.post(`/api/moderation/materials/${up.body.material._id}/reject`).send({ reason: 'Unreadable scan' });
    expect(rej.status).toBe(200);
    expect(rej.body.material.status).toBe('rejected');

  });
});
