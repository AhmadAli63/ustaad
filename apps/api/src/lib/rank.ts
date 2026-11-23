/** Pure ranking helpers (unit-tested). */

export type Ranked = { id: string };

/** Reciprocal Rank Fusion: score = Σ 1/(k + rank_i), rank starting at 1. Returns ids sorted by fused score. */
export function rrfMerge(lists: Ranked[][], k = 60): { id: string; score: number; ranks: (number | null)[] }[] {
  const map = new Map<string, { score: number; ranks: (number | null)[] }>();
  lists.forEach((list, li) => {
    const seen = new Set<string>();
    list.forEach((item, idx) => {
      if (seen.has(item.id)) return;
      seen.add(item.id);
      const e = map.get(item.id) ?? { score: 0, ranks: lists.map(() => null) };
      e.score += 1 / (k + idx + 1);
      e.ranks[li] = idx + 1;
      map.set(item.id, e);
    });
  });
  return [...map.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.score - a.score);
}

export type IntentTeacher = { id: string; name: string };
export type ParsedIntent = {
  query: string;
  teacherId?: string;
  examType?: 'midterm' | 'final' | 'quiz' | 'assignment' | 'sessional';
  year?: number;
  kind?: 'question';
  matched: string[];
};

const EXAM_WORDS: [RegExp, NonNullable<ParsedIntent['examType']>][] = [
  [/\b(finals?|final[- ]?terms?|final exams?)\b/i, 'final'],
  [/\b(mid[- ]?terms?|mids?|midterm exams?)\b/i, 'midterm'],
  [/\b(quiz(?:zes)?|quizes)\b/i, 'quiz'],
  [/\b(assignments?)\b/i, 'assignment'],
  [/\b(sessionals?)\b/i, 'sessional'],
];
const FILLER = /\b(questions?|qs|past papers?|papers?|from|in|of|by|the|about|on|asked|came|exam|exams|teacher'?s?)\b/gi;
const TITLES = /\b(sir|dr\.?|prof\.?|professor|ms\.?|mr\.?|mrs\.?|madam|miss|maam|ma'am)\s+/gi;

/**
 * Cheap rule-based intent pass: "deadlock questions from Sir Ahmed's finals 2024"
 * → { query: "deadlock", teacherId: <Ahmed>, examType: "final", year: 2024, kind: "question" }.
 */
export function parseIntent(raw: string, teachers: IntentTeacher[], now = new Date()): ParsedIntent {
  let q = ` ${raw} `;
  const out: ParsedIntent = { query: raw.trim(), matched: [] };

  const year = q.match(/\b(19[9]\d|20\d{2})\b/);
  if (year && Number(year[1]) <= now.getFullYear() + 1) {
    out.year = Number(year[1]);
    out.matched.push(year[1]!);
    q = q.replace(year[0], ' ');
  }

  for (const [re, type] of EXAM_WORDS) {
    const m = q.match(re);
    if (m) {
      out.examType = type;
      out.matched.push(m[0]);
      q = q.replace(re, ' ');
      break;
    }
  }

  // Teacher: full name, or a distinctive name part (≥3 chars) preceded by a title or followed by 's
  const lower = q.toLowerCase();
  let best: { t: IntentTeacher; span: string } | null = null;
  for (const t of teachers) {
    const full = t.name.toLowerCase();
    if (lower.includes(full)) {
      best = { t, span: full };
      break;
    }
    for (const part of full.split(/\s+/).filter((p) => p.length >= 3 && !/^teacher$/.test(p))) {
      const re = new RegExp(`(\\b(sir|dr\\.?|prof\\.?|ms\\.?|mr\\.?|madam|miss)\\s+${part}\\b|\\b${part}'s\\b|\\b${part}\\b)`, 'i');
      const m = lower.match(re);
      if (m && (!best || m[0].length > best.span.length)) best = { t, span: m[0] };
    }
  }
  if (best) {
    out.teacherId = best.t.id;
    out.matched.push(best.span);
    q = q.replace(new RegExp(best.span.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), ' ');
  }

  const hadQuestionWord = /\b(questions?|qs|past papers?)\b/i.test(raw);
  if (out.examType && out.examType !== 'assignment') out.kind = 'question';
  else if (hadQuestionWord) out.kind = 'question';

  const cleaned = q.replace(TITLES, ' ').replace(/'s\b/g, ' ').replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
  out.query = cleaned || raw.trim();
  return out;
}

/** Bayesian-average resource score (Section 8.3). */
export function resourceScore(s: { ratingsCount: number; ratingAvg: number; completions: number; starts: number; quizUplift: number }) {
  const C = 5;
  const m = 3.5;
  const bayes = (C * m + s.ratingsCount * s.ratingAvg) / (C + s.ratingsCount);
  const completionRate = Math.min(1, s.completions / Math.max(s.starts, 1));
  const uplift = Math.max(-20, Math.min(20, s.quizUplift));
  const score = 0.5 * (bayes / 5) + 0.3 * completionRate + 0.2 * ((uplift + 20) / 40);
  return { score: Math.round(score * 10_000) / 10_000, bayes, completionRate, uplift };
}

/** Highlights: returns snippet around first hit plus the matched terms (UI wraps them in <mark>). */
export function snippet(text: string, query: string, len = 260): { snippet: string; terms: string[] } {
  const terms = [...new Set(query.toLowerCase().split(/\W+/).filter((t) => t.length > 2))];
  const lower = text.toLowerCase();
  const first = terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0;
  const start = Math.max(0, first - 60);
  const s = text.slice(start, start + len).replace(/\s+/g, ' ').trim();
  return { snippet: (start > 0 ? '…' : '') + s + (start + len < text.length ? '…' : ''), terms };
}
