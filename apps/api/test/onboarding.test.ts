import { describe, expect, it } from 'vitest';
import { app, makeUser, makeWorld } from './helpers.js';
import request from 'supertest';

describe('hierarchy + onboarding', () => {
  it('walks university → department → degree → courses and onboards', async () => {
    const w = await makeWorld();
    const unis = await request(app).get('/api/universities');
    expect(unis.body.items.some((u: { _id: string }) => u._id === String(w.uni._id))).toBe(true);
    const depts = await request(app).get(`/api/universities/${w.uni._id}/departments`);
    expect(depts.body.items[0].name).toBe('CS');
    const degrees = await request(app).get(`/api/departments/${w.dept._id}/degrees`);
    expect(degrees.body.items[0].code).toBe('BSE');
    const courses = await request(app).get(`/api/degrees/${w.degree._id}/courses?semester=5`);
    expect(courses.body.items[0].offerings[0].teacherId.name).toBe('Rana Ajmal');

    const { agent } = await makeUser('student', undefined, { onboarded: false });
    const res = await agent.post('/api/me/onboarding').send({
      universityId: String(w.uni._id),
      departmentId: String(w.dept._id),
      degreeId: String(w.degree._id),
      semester: 5,
      section: 'A',
      regNo: 'FA24-BSE-012',
      enrollments: [String(w.offering._id)],
      profile: { weeklyHours: 10, preferredDays: ['mon', 'wed'], learningStyle: 'video', language: 'en', goals: [], interests: [] },
    });
    expect(res.status).toBe(200);
    expect(res.body.user.onboarded).toBe(true);

    const mine = await agent.get('/api/me/courses');
    expect(mine.body.items).toHaveLength(1);
    const hub = await agent.get(`/api/offerings/${w.offering._id}`);
    expect(hub.status).toBe(200);
    expect(hub.body.course.title).toBe('Web Technologies');
  });
});
