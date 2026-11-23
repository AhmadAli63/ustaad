import http from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { reloadEnv } from '../src/config/env.js';
import { weekStartOf } from '../src/lib/plan-alloc.js';
import { Notification, QuizAttempt, Resource, ResourceFeedback, StudyPlan, User, WorkflowRun } from '../src/models/index.js';
import { triggerOptions, triggerPlan } from '../src/workflows/trigger.js';
import { app, enroll, makeUser, makeWorld } from './helpers.js';

const INTERNAL = { 'x-internal-key': 'test-internal-key' };

describe('study plans', () => {
  let w: Awaited<ReturnType<typeof makeWorld>>;
  let s: Awaited<ReturnType<typeof makeUser>>;
  beforeAll(async () => {
    w = await makeWorld();
    s = await makeUser('student', w.uni._id, {
      profile: { weeklyHours: 6, preferredDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], learningStyle: 'video', language: 'en', goals: [], interests: [] },
    });
    await enroll(s.user._id, w.offering._id);
  });

  it('internal plan workflow builds a week plan respecting weekly hours and logs a WorkflowRun', async () => {
    const res = await request(app).post(`/internal/workflows/plan/${s.user._id}`).set(INTERNAL).send({ reason: 'manual' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    const plan = await StudyPlan.findOne({ userId: s.user._id }).lean();
    const minutes = plan!.sessions.reduce((a, x) => a + x.minutes, 0);
    // budget is scaled to the days left this week; never more than the weekly hours
    expect(minutes).toBeGreaterThan(0);
    expect(minutes).toBeLessThanOrEqual(6 * 60 + 15);
    expect(plan!.sessions.every((x) => x.minutes >= 30 && x.minutes <= 90)).toBe(true);
    expect(plan!.sessions[0]!.topic).toBeTruthy();
    const run = await WorkflowRun.findOne({ workflow: 'plan', trigger: 'n8n' }).lean();
    expect(run?.status).toBe('ok');
    expect(await Notification.exists({ userId: s.user._id, type: 'plan' })).toBeTruthy();
  });

  it('student can view the plan, mark a session done, and regenerate', async () => {
    const cur = await s.agent.get('/api/plan/current');
    expect(cur.body.plan.sessions[0].course.title).toBe('Web Technologies');
    const sid = cur.body.plan.sessions[0]._id;
    expect((await s.agent.patch(`/api/plan/sessions/${sid}`).send({ status: 'done' })).status).toBe(200);
    expect((await s.agent.post('/api/plan/regenerate')).status).toBe(202);
    const after = await s.agent.get('/api/plan/current');
    // done sessions survive regeneration
    expect(after.body.plan.sessions.some((x: { _id: string; status: string }) => x._id === sid && x.status === 'done')).toBe(true);
  });

  it('replan sweep marks past sessions missed and rebalances after 2 misses', async () => {
    const weekStart = weekStartOf(new Date());
    const before = new Date(weekStart.getTime() - 1); // ensure "past" relative to a fake now
    void before;
    const plan = await StudyPlan.findOne({ userId: s.user._id, weekStart });
    const yesterday = new Date(Date.now() - 86_400_000);
    plan!.sessions.push(
      { offeringId: w.offering._id, topic: 'HTTP', day: yesterday, minutes: 30, status: 'planned' } as never,
      { offeringId: w.offering._id, topic: 'REST APIs', day: yesterday, minutes: 30, status: 'planned' } as never,
    );
    await plan!.save();
    const res = await request(app).post('/internal/workflows/replan-sweep').set(INTERNAL);
    expect(res.body.output.markedMissed).toBeGreaterThanOrEqual(2);
    expect(res.body.output.replanned).toBeGreaterThanOrEqual(1);
    const rebuilt = await StudyPlan.findOne({ userId: s.user._id, weekStart }).lean();
    expect(rebuilt!.reason).toBe('rebalance');
  });
});

describe('resource ranking + weekly report', () => {
  it('scores resources from feedback and shows reason text', async () => {
    const w = await makeWorld();
    const s = await makeUser('student', w.uni._id);
    await enroll(s.user._id, w.offering._id);
    const good = await Resource.create({ courseId: w.course._id, topics: ['REST APIs'], type: 'youtube_playlist', url: 'https://youtube.com/playlist?list=a', title: 'Good' });
    const meh = await Resource.create({ courseId: w.course._id, topics: ['REST APIs'], type: 'youtube_playlist', url: 'https://youtube.com/playlist?list=b', title: 'Meh' });
    const users = await Promise.all([1, 2, 3, 4].map(() => makeUser('student', w.uni._id)));
    for (const u of users) {
      await ResourceFeedback.create({ resourceId: good._id, userId: u.user._id, rating: 5, completed: true });
      await ResourceFeedback.create({ resourceId: meh._id, userId: u.user._id, rating: 2, completed: false });
    }
    await s.agent.post(`/api/resources/${good._id}/start`).expect(200);
    await s.agent.post(`/api/resources/${good._id}/feedback`).send({ rating: 4, completed: true }).expect(200);

    const res = await request(app).post('/internal/workflows/rank-resources').set(INTERNAL);
    expect(res.body.status).toBe('ok');
    expect(res.body.output.discovery.skipped).toMatch(/YOUTUBE_API_KEY/);
    const list = await s.agent.get(`/api/offerings/${w.offering._id}/resources`);
    expect(list.body.items[0].title).toBe('Good');
    expect(list.body.items[0].reason).toBe('4.8★ from 5 students · 100% finished');
    expect(list.body.items[0].myFeedback.rating).toBe(4);
    expect(list.body.items[0].score).toBeGreaterThan(list.body.items[1].score);
  });

  it('weekly report notifies each active student', async () => {
    const w = await makeWorld();
    const s = await makeUser('student', w.uni._id);
    await enroll(s.user._id, w.offering._id);
    await QuizAttempt.create({ userId: s.user._id, offeringId: w.offering._id, source: 'tutor', score: 80, questions: [] });
    const res = await request(app).post('/internal/workflows/weekly-report').set(INTERNAL);
    expect(res.body.status).toBe('ok');
    expect(res.body.output.sent).toBe(await User.countDocuments({ role: 'student', onboarded: true, emailVerified: true }));
    const n = await Notification.findOne({ userId: s.user._id, type: 'weekly_report' }).lean();
    expect(n!.body).toMatch(/Quiz average: Web Technologies 80%/);
  });
});

describe('workflow triggers: n8n webhook vs in-process fallback', () => {
  it('posts to the n8n webhook when N8N_BASE_URL is set, and falls back inline when n8n is down', async () => {
    const hits: string[] = [];
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        hits.push(`${req.url} ${body}`);
        res.end('{}');
      });
    });
    await new Promise<void>((r) => server.listen(0, r));
    const port = (server.address() as AddressInfo).port;
    triggerOptions.inline = false;
    try {
      process.env.N8N_BASE_URL = `http://127.0.0.1:${port}`;
      reloadEnv();
      expect(await triggerPlan('6b04201d2030b56565c0a776', 'manual')).toBe('n8n');
      expect(hits[0]).toBe('/webhook/ustaad-plan {"userId":"6b04201d2030b56565c0a776","reason":"manual"}');

      server.close();
      process.env.N8N_BASE_URL = 'http://127.0.0.1:1';
      reloadEnv();
      expect(await triggerPlan('6b04201d2030b56565c0a776', 'manual')).toBe('inline');
      // the fallback runs in the background; wait for its WorkflowRun to settle
      for (let i = 0; i < 50 && (await WorkflowRun.exists({ status: 'running' })); i++) await new Promise((r) => setTimeout(r, 100));
      expect(await WorkflowRun.exists({ workflow: 'plan', trigger: 'manual', status: { $ne: 'running' } })).toBeTruthy();
    } finally {
      triggerOptions.inline = true;
      process.env.N8N_BASE_URL = '';
      reloadEnv();
      server.close();
    }
  });
});
