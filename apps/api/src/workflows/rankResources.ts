import { Types } from 'mongoose';
import { resourceScore } from '../lib/rank.js';
import { QuizAttempt, Resource, ResourceFeedback } from '../models/index.js';

/** quizUplift: avg quiz score on the topic for completers minus non-completers (0 unless ≥ 3 students per side). */
export async function quizUplift(resourceId: Types.ObjectId, topics: string[]) {
  const fb = await ResourceFeedback.find({ resourceId }).lean();
  const done = fb.filter((f) => f.completed).map((f) => f.userId);
  const notDone = fb.filter((f) => !f.completed).map((f) => f.userId);
  if (done.length < 3 || notDone.length < 3) return 0;
  const avg = async (users: Types.ObjectId[]) => {
    const [r] = await QuizAttempt.aggregate<{ avg: number; n: number }>([
      { $match: { userId: { $in: users }, topic: { $in: topics } } },
      { $group: { _id: '$userId', s: { $avg: '$score' } } },
      { $group: { _id: null, avg: { $avg: '$s' }, n: { $sum: 1 } } },
    ]);
    return r && r.n >= 3 ? r.avg : null;
  };
  const [a, b] = await Promise.all([avg(done), avg(notDone)]);
  if (a === null || b === null) return 0;
  return Math.max(-20, Math.min(20, Math.round((a - b) * 10) / 10));
}

export function reasonText(stats: { ratingsCount: number; ratingAvg: number; completions: number; starts: number; quizUplift: number }) {
  const parts: string[] = [];
  if (stats.ratingsCount) parts.push(`${stats.ratingAvg.toFixed(1)}★ from ${stats.ratingsCount} student${stats.ratingsCount === 1 ? '' : 's'}`);
  if (stats.starts) parts.push(`${Math.round((stats.completions / Math.max(stats.starts, 1)) * 100)}% finished`);
  if (stats.quizUplift) parts.push(`${stats.quizUplift > 0 ? '+' : ''}${Math.round(stats.quizUplift)} quiz points`);
  return parts.join(' · ') || 'New: no ratings yet';
}

export async function rankResources() {
  const resources = await Resource.find({}).lean();
  for (const r of resources) {
    const fb = await ResourceFeedback.find({ resourceId: r._id }).lean();
    const rated = fb.filter((f) => typeof f.rating === 'number');
    const stats = {
      ratingsCount: rated.length,
      ratingAvg: rated.length ? rated.reduce((s, f) => s + f.rating!, 0) / rated.length : 0,
      completions: fb.filter((f) => f.completed).length,
      starts: fb.length,
      quizUplift: await quizUplift(r._id, r.topics),
    };
    const { score } = resourceScore(stats);
    await Resource.updateOne({ _id: r._id }, { stats, score: r.placeholder ? 0 : score, rankUpdatedAt: new Date() });
  }
  return { ranked: resources.length };
}
