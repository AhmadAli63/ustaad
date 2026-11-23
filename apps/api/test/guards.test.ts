import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app, makeUser, makeWorld } from './helpers.js';

describe('role and internal-key guards', () => {
  it('requires login for protected routes', async () => {
    expect((await request(app).get('/api/me/courses')).status).toBe(401);
  });

  it('blocks students from admin and moderation routes, allows admins', async () => {
    const { uni } = await makeWorld();
    const { agent: student } = await makeUser('student', uni._id);
    const { agent: moderator } = await makeUser('moderator', uni._id);
    const { agent: admin } = await makeUser('admin', uni._id);

    expect((await student.get('/api/admin/universities')).status).toBe(403);
    expect((await student.get('/api/moderation/queue')).status).toBe(403);
    expect((await moderator.get('/api/admin/universities')).status).toBe(403);
    expect((await moderator.get('/api/moderation/queue')).status).toBe(200);
    expect((await admin.get('/api/admin/universities')).status).toBe(200);
    expect((await admin.get('/api/moderation/queue')).status).toBe(200);
  });

  it('protects /internal with x-internal-key', async () => {
    expect((await request(app).get('/internal/ping')).status).toBe(401);
    expect((await request(app).get('/internal/ping').set('x-internal-key', 'wrong')).status).toBe(401);
    expect((await request(app).get('/internal/ping').set('x-internal-key', 'test-internal-key')).status).toBe(200);
  });

  it('admin CRUD validates and creates', async () => {
    const { uni } = await makeWorld();
    const { agent: admin } = await makeUser('admin', uni._id);
    const bad = await admin.post('/api/admin/universities').send({ name: 'X' });
    expect(bad.status).toBe(400);
    const ok = await admin.post('/api/admin/universities').send({ name: 'New Uni', slug: 'new-uni' });
    expect(ok.status).toBe(201);
    const patched = await admin.patch(`/api/admin/universities/${ok.body.item._id}`).send({ city: 'Lahore' });
    expect(patched.body.item.city).toBe('Lahore');
  });
});
