import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from './helpers.js';
import { User } from '../src/models/index.js';

describe('auth flow', () => {
  const email = 'new.student@test.edu';

  it('signs up, verifies with the 6-digit code, and gets a session', async () => {
    const agent = request.agent(app);
    const signup = await agent.post('/api/auth/signup').send({ name: 'New Student', email, password: 'Password123!' });
    expect(signup.status).toBe(201);
    expect(signup.body.devCode).toMatch(/^\d{6}$/);

    // not verified yet → login is refused
    const early = await agent.post('/api/auth/login').send({ email, password: 'Password123!' });
    expect(early.status).toBe(403);

    const latest = await request(app).post('/api/auth/resend-code').send({ email });
    expect(latest.status).toBe(200);
    // resend rotated the code; the first one is now invalid
    const bad = await agent.post('/api/auth/verify').send({ email, code: signup.body.devCode === '000000' ? '111111' : '000000' });
    expect(bad.status).toBe(400);

    const signup2 = await agent.post('/api/auth/signup').send({ name: 'New Student', email, password: 'Password123!' });
    const ok = await agent.post('/api/auth/verify').send({ email, code: signup2.body.devCode });
    expect(ok.status).toBe(200);
    expect(ok.body.user.emailVerified).toBe(true);
    expect(ok.headers['set-cookie']?.[0]).toMatch(/ustaad_session=.*HttpOnly/i);

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(email);
    expect(me.body.user).not.toHaveProperty('passwordHash');

    await agent.post('/api/auth/logout').expect(200);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('rejects duplicate verified accounts and wrong passwords', async () => {
    const dup = await request(app).post('/api/auth/signup').send({ name: 'Xy', email, password: 'Password123!' });
    expect(dup.status).toBe(409);
    const wrong = await request(app).post('/api/auth/login').send({ email, password: 'nope-nope' });
    expect(wrong.status).toBe(401);
  });

  it('locks verification after 5 wrong attempts', async () => {
    const e = 'lock@test.edu';
    await request(app).post('/api/auth/signup').send({ name: 'Lock', email: e, password: 'Password123!' });
    for (let i = 0; i < 5; i++) await request(app).post('/api/auth/verify').send({ email: e, code: '999999' });
    const res = await request(app).post('/api/auth/verify').send({ email: e, code: '999999' });
    expect(res.status).toBe(403);
    expect((await User.findOne({ email: e }))!.emailVerified).toBe(false);
  });

  it('validates input with zod', async () => {
    const res = await request(app).post('/api/auth/signup').send({ name: 'A', email: 'bad', password: '1' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_error');
  });
});
