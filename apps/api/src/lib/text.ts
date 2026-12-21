/** Pure text helpers used by ingestion. Token counts are estimated as chars/4. */

export const estimateTokens = (s: string) => Math.ceil(s.length / 4);

export type NoteChunk = { heading: string; text: string };

/**
 * Heading-aware chunker: splits on markdown/numbered headings, then packs paragraphs into chunks of about
 * `targetTokens` with `overlapTokens` of trailing context carried into the next chunk of the same section.
 */
export function chunkNotes(text: string, targetTokens = 700, overlapTokens = 100): NoteChunk[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const sections: { heading: string; body: string[] }[] = [];
  let current = { heading: '', body: [] as string[] };
  const isHeading = (l: string) => /^#{1,6}\s+\S/.test(l) || /^(slide|lecture|chapter|unit)\s+\d+[:.)-]/i.test(l.trim());
  for (const line of lines) {
    if (isHeading(line)) {
      if (current.body.join('').trim() || current.heading) sections.push(current);
      current = { heading: line.replace(/^#+\s*/, '').trim(), body: [] };
    } else current.body.push(line);
  }
  sections.push(current);

  const maxChars = targetTokens * 4;
  const overlapChars = overlapTokens * 4;
  const out: NoteChunk[] = [];
  for (const s of sections) {
    const paras = s.body.join('\n').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    if (!paras.length) continue;
    let buf = '';
    const flush = () => {
      if (buf.trim()) out.push({ heading: s.heading, text: (s.heading ? `${s.heading}\n` : '') + buf.trim() });
    };
    for (const p of splitLong(paras, maxChars)) {
      if (buf && buf.length + p.length + 2 > maxChars) {
        flush();
        buf = tail(buf, overlapChars) + '\n\n' + p;
      } else buf = buf ? `${buf}\n\n${p}` : p;
    }
    flush();
  }
  return out;
}

function splitLong(paras: string[], max: number): string[] {
  const res: string[] = [];
  for (const p of paras) {
    if (p.length <= max) res.push(p);
    else {
      const sentences = p.match(/[^.!?]+[.!?]+\s*|[^.!?]+$/g) ?? [p];
      let b = '';
      for (const s of sentences) {
        if (b.length + s.length > max && b) {
          res.push(b.trim());
          b = '';
        }
        b += s;
      }
      if (b.trim()) res.push(b.trim());
    }
  }
  return res;
}

function tail(s: string, n: number) {
  if (s.length <= n) return s;
  const cut = s.slice(-n);
  const sp = cut.indexOf(' ');
  return sp > 0 ? cut.slice(sp + 1) : cut;
}

export type HeuristicQuestion = { number: string; text: string; marks?: number };

/** Splits an exam paper into questions using numbering like "Q1.", "Question 2", "3)" at line start. */
export function splitQuestionsHeuristic(text: string): HeuristicQuestion[] {
  const re = /^\s*(?:Q(?:uestion)?\.?\s*(\d+[a-z]?)|(\d{1,2})[.)])\s*[:.)-]?\s*/gim;
  const matches = [...text.matchAll(re)];
  if (matches.length < 2) return [];
  return matches.map((m, i) => {
    const start = m.index! + m[0].length;
    const end = i + 1 < matches.length ? matches[i + 1]!.index! : text.length;
    const body = text.slice(start, end).trim();
    const marks = body.match(/\(\s*(\d{1,3})\s*marks?\s*\)|\[\s*(\d{1,3})\s*marks?\s*\]/i);
    return {
      number: (m[1] ?? m[2])!,
      text: body.replace(/\s+\n/g, '\n'),
      marks: marks ? Number(marks[1] ?? marks[2]) : undefined,
    };
  });
}

const STOP = new Set('the a an and or of to in on for with is are be by as at from this that what how why when which explain describe write give using use between'.split(' '));

function words(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9+/ ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w))
    .map((w) => w.replace(/(ing|es|s)$/, ''));
}

/** Picks syllabus topics whose keywords appear in the text (no-LLM fallback). */
export function matchTopics(text: string, syllabus: string[], max = 3): string[] {
  const tw = new Set(words(text));
  return syllabus
    .map((topic) => {
      const kw = words(topic);
      const hits = kw.filter((k) => tw.has(k)).length;
      return { topic, score: kw.length ? hits / kw.length : 0, hits };
    })
    .filter((t) => t.hits > 0 && (t.score >= 0.25 || t.hits >= 2))
    .sort((a, b) => b.score - a.score || b.hits - a.hits)
    .slice(0, max)
    .map((t) => t.topic);
}

/** "Final 2025 · Q4" / "Notes · Normalization" */
export function sourceLabel(opts: { kind: string; examType?: string | null; year?: number | null; questionNumber?: string; heading?: string; title: string }) {
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  if (opts.questionNumber) {
    const exam = opts.examType ? cap(opts.examType) : opts.kind === 'quiz' ? 'Quiz' : 'Paper';
    return `${exam}${opts.year ? ` ${opts.year}` : ''} · Q${opts.questionNumber.replace(/^\s*(?:q(?:uestion)?|#)\s*\.?\s*/i, '')}`;
  }
  const kind = opts.kind === 'slides' ? 'Slides' : opts.kind === 'assignment' ? 'Assignment' : 'Notes';
  const head = (opts.heading || opts.title).replace(/\s*\((sample|synthetic)[^)]*\)/gi, '').trim();
  return `${kind} · ${head.length > 60 ? head.slice(0, 57) + '…' : head}`;
}
