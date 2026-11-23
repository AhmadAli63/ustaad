import { MockEmbeddingModelV4, MockLanguageModelV4 } from 'ai/test';
import { setAiOverrides } from '../src/ai/provider.js';

/**
 * Deterministic "semantic" embedder for tests: maps text onto a handful of concept dimensions via keyword groups,
 * so e.g. "deadlock" and "processes hold a resource and wait in a circle" land close together.
 */
const CONCEPTS: string[][] = [
  ['deadlock', 'circular', 'circle', 'wait', 'hold', 'holds', 'banker', 'safe state', 'starvation'],
  ['http', 'request', 'response', 'status code', 'get', 'post'],
  ['rest', 'endpoint', 'api', 'resource'],
  ['css', 'flexbox', 'grid', 'layout', 'centre', 'center'],
  ['react', 'hook', 'hooks', 'useeffect', 'usestate', 'props', 'state'],
  ['jwt', 'token', 'authentication', 'cookie', 'session'],
  ['normalization', 'normal form', 'redundancy', 'bcnf', 'functional dependency'],
  ['scheduling', 'round robin', 'fcfs', 'gantt', 'burst'],
  ['paging', 'page fault', 'frames', 'lru', 'fifo'],
  ['websocket', 'real-time', 'chat', 'socket'],
];
const DIMS = Number(process.env.EMBEDDING_DIMENSIONS ?? 1536);

export function fakeVector(text: string): number[] {
  const t = text.toLowerCase();
  const v = new Array(DIMS).fill(0);
  CONCEPTS.forEach((words, i) => {
    v[i] = words.reduce((s, w) => s + (t.includes(w) ? 1 : 0), 0);
  });
  // tiny deterministic noise so distinct texts are not identical
  let h = 0;
  for (const ch of t) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  v[DIMS - 1] = ((h % 1000) / 1000) * 0.05 + 0.01;
  return v;
}

export const fakeEmbedding = new MockEmbeddingModelV4({
  maxEmbeddingsPerCall: 100,
  doEmbed: async ({ values }) => ({ embeddings: values.map((v) => fakeVector(String(v))), warnings: [] }),
});

/** A language model that answers every generate call with the given JSON/text. */
export function fakeChat(respond: (prompt: string) => string) {
  return new MockLanguageModelV4({
    doGenerate: async (opts) => {
      const prompt = JSON.stringify(opts.prompt);
      return {
        content: [{ type: 'text', text: respond(prompt) }],
        finishReason: { unified: 'stop', raw: 'stop' },
        usage: { inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 10, text: 10, reasoning: 0 } },
        warnings: [],
      };
    },
  });
}

export function useFakeEmbeddings() {
  setAiOverrides({ embedding: fakeEmbedding });
}
export function clearFakes() {
  setAiOverrides({});
}
