import { Types } from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { resourceScore } from '../lib/rank.js';
import { Course, QuizAttempt, Resource, ResourceFeedback } from '../models/index.js';

const MAX_SEARCHES = 50;
const YT = 'https://www.googleapis.com/youtube/v3';

type YtPlaylist = { id: { playlistId: string }; snippet: { title: string; channelTitle: string; thumbnails?: { medium?: { url: string } } } };

/** Discovery: for topics with < 3 resources, search YouTube playlists (max 50 searches per run). */
export async function discoverResources() {
  if (!env.YOUTUBE_API_KEY) return { searches: 0, added: 0, skipped: 'YOUTUBE_API_KEY not set' };
  let searches = 0;
  let added = 0;
  const courses = await Course.find({}).lean();
  outer: for (const c of courses) {
    for (const topic of c.topics) {
      const count = await Resource.countDocuments({ courseId: c._id, topics: topic, placeholder: { $ne: true } });
      if (count >= 3) continue;
      if (searches >= MAX_SEARCHES) break outer;
      searches++;
      const q = new URLSearchParams({ part: 'snippet', type: 'playlist', maxResults: '5', q: `${c.title} ${topic}`, key: env.YOUTUBE_API_KEY, relevanceLanguage: 'en' });
      const res = await fetch(`${YT}/search?${q}`, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) {
        logger.warn({ status: res.status }, 'YouTube search failed; stopping discovery');
        break outer;
      }
      const items = ((await res.json()) as { items?: YtPlaylist[] }).items ?? [];
      const ids = items.map((i) => i.id.playlistId).filter(Boolean);
      const details = ids.length
        ? (((await (await fetch(`${YT}/playlists?${new URLSearchParams({ part: 'contentDetails', id: ids.join(','), key: env.YOUTUBE_API_KEY })}`)).json()) as {
            items?: { id: string; contentDetails: { itemCount: number } }[];
          }).items ?? [])
        : [];
      for (const it of items) {
        const url = `https://www.youtube.com/playlist?list=${it.id.playlistId}`;
        const r = await Resource.updateOne(
          { courseId: c._id, url },
          {
            $setOnInsert: {
              courseId: c._id,
              type: 'youtube_playlist',
              url,
              title: it.snippet.title,
              channel: it.snippet.channelTitle,
              thumbnailUrl: it.snippet.thumbnails?.medium?.url,
              itemCount: details.find((d) => d.id === it.id.playlistId)?.contentDetails.itemCount,
              source: 'youtube_api',
            },
            $addToSet: { topics: topic },
          },
          { upsert: true },
        );
        if (r.upsertedCount) added++;
      }
      // a real resource replaces the placeholder for this topic
      if (items.length) await Resource.deleteMany({ courseId: c._id, topics: topic, placeholder: true });
    }
  }
  return { searches, added };
}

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
  const discovery = await discoverResources().catch((err) => ({ error: String(err) }));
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
  return { discovery, ranked: resources.length };
}
