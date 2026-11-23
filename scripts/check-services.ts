/** Read-only check of every configured service. Usage: `pnpm check:services` (prints no secrets). */
import { v2 as cloudinary } from '../apps/api/node_modules/cloudinary/cloudinary.js';
import { RoomServiceClient } from '../apps/api/node_modules/livekit-server-sdk/dist/index.js';
import { configured, env, avatarProvider, voiceProvider } from '../apps/api/src/config/env.js';
import { subscription as elevenSubscription } from '../apps/api/src/services/elevenlabs.js';

const c = configured();
const rows: [string, string][] = [];
async function check(name: string, enabled: boolean, fn: () => Promise<string>) {
  if (!enabled) return rows.push([name, '– not configured']);
  try {
    rows.push([name, `✅ ${await fn()}`]);
  } catch (err) {
    const e = err as { message?: string; error?: { message?: string } };
    rows.push([name, `❌ ${(e?.message ?? e?.error?.message ?? 'failed').replace(/(key|secret)[^ ]*/gi, '$1').slice(0, 160)}`]);
  }
}

await check('Gemini / OpenAI (LLM)', c.llm, async () => {
  const { generateText } = await import('../apps/api/node_modules/ai/dist/index.js');
  const { chatModel } = await import('../apps/api/src/ai/provider.js');
  const r = await generateText({ model: chatModel(), prompt: 'Reply with OK.', maxRetries: 0 });
  return `${env.LLM_PROVIDER}/${env.LLM_MODEL ?? 'default'} replied "${r.text.trim().slice(0, 10)}"`;
});
await check('Embeddings', c.embeddings, async () => {
  const { embedOne } = await import('../apps/api/src/ai/embeddings.js');
  return `${(await embedOne('hello')).length} dims (index expects ${env.EMBEDDING_DIMENSIONS})`;
});
await check('Cloudinary', c.cloudinary, async () => {
  cloudinary.config({ cloud_name: env.CLOUDINARY_CLOUD_NAME, api_key: env.CLOUDINARY_API_KEY, api_secret: env.CLOUDINARY_API_SECRET });
  return (await cloudinary.api.ping()).status;
});
await check('LiveKit', c.livekit, async () => {
  const rooms = await new RoomServiceClient(env.LIVEKIT_URL!.replace(/^wss:/, 'https:'), env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET).listRooms();
  return `${rooms.length} active rooms`;
});
await check('Anam (video avatar)', c.anam, async () => {
  const r = await fetch('https://api.anam.ai/v1/avatars?perPage=1', { headers: { Authorization: `Bearer ${env.ANAM_API_KEY}` } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return 'key accepted';
});
await check('ElevenLabs (voice)', c.elevenlabs, async () => {
  const s = await elevenSubscription();
  return `plan ${s.tier}, ${s.charactersLeft} characters left, voice cloning via API: ${s.canClone ? 'YES' : 'NO (needs Starter plan or higher)'}`;
});
await check('Fish Audio (voice)', c.fishaudio, async () => {
  const r = await fetch('https://api.fish.audio/model?self=true&page_size=1', { headers: { Authorization: `Bearer ${env.FISH_API_KEY}` } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return 'key accepted (free API can use voices; cloning needs credit or the website)';
});
await check('YouTube', c.youtube, async () => {
  const r = await fetch(`https://www.googleapis.com/youtube/v3/search?part=id&type=playlist&maxResults=1&q=react&key=${env.YOUTUBE_API_KEY}`);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return 'search works';
});

console.log('\nUstaad service check\n');
for (const [n, s] of rows) console.log(`  ${n.padEnd(24)} ${s}`);
console.log(`\n  Voice provider in use:  ${voiceProvider() ?? 'none (stock voice)'}`);
console.log(`  Avatar provider in use: ${avatarProvider() ?? 'none (voice-only lessons)'}\n`);
process.exit(0);
