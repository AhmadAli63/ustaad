/**
 * One-command setup of the WhatsApp tutor stack (docs/WHATSAPP.md). Idempotent: safe to re-run.
 *
 *   pnpm whatsapp:setup
 *
 * 1. fills missing secrets in .env (random), 2. starts the "whatsapp" compose profile, 3. bootstraps Chatwoot
 * (account, admin, API token), 4. creates the API inbox "WhatsApp (WAHA)" and the agent bot "Ustaad Tutor" pointing
 * at n8n, 5. creates the WAHA session + WAHA's built-in Chatwoot app and points the inbox webhook at WAHA,
 * 6. imports and publishes the n8n workflow. Then you scan the QR code with the bot's phone.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const ENV_FILE = path.join(ROOT, '.env');
const INBOX_NAME = 'WhatsApp (WAHA)';
const BOT_NAME = 'Ustaad Tutor';
const SESSION = process.env.WAHA_SESSION || 'default';
const APP_ID = `ustaad-chatwoot-${SESSION}`;
const N8N_HOOK = 'http://n8n:5678/webhook/ustaad-whatsapp';
const WORKFLOW_ID = 'UstaadWhatsapp01';

const DEFAULT_SECRET = 'change-me-long-random';
const rand = (n = 24) => randomBytes(n).toString('base64url');

function readEnv(): string {
  return existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8') : '';
}
function getEnv(k: string): string | undefined {
  const m = new RegExp(`^${k}=(.*)$`, 'm').exec(readEnv());
  const v = m?.[1]?.replace(/\s+#.*$/, '').replace(/^"|"$/g, '').trim();
  return v || undefined;
}
function setEnv(values: Record<string, string | number>) {
  let text = readEnv();
  for (const [k, v] of Object.entries(values)) {
    const line = `${k}=${v}`;
    const re = new RegExp(`^${k}=.*$`, 'm');
    text = re.test(text) ? text.replace(re, line) : `${text.replace(/\n?$/, '\n')}${line}\n`;
  }
  writeFileSync(ENV_FILE, text);
}

const sh = (args: string[], opts: { input?: string; quiet?: boolean } = {}) =>
  execFileSync('docker', args, { cwd: ROOT, encoding: 'utf8', input: opts.input, stdio: ['pipe', 'pipe', opts.quiet ? 'pipe' : 'inherit'] });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const step = (s: string) => console.log(`\n→ ${s}`);

async function waitFor(name: string, url: string, tries = 90) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return;
    } catch {
      /* not up yet */
    }
    await sleep(2000);
  }
  throw new Error(`${name} did not come up at ${url} (docker compose --profile whatsapp logs ${name})`);
}

async function main() {
  if (!existsSync(ENV_FILE)) throw new Error('Create .env first: cp .env.example .env');

  step('secrets in .env');
  const secrets: Record<string, string> = {};
  const need = (k: string, make: () => string) => {
    const v = getEnv(k);
    if (!v || v === DEFAULT_SECRET) secrets[k] = make();
  };
  need('WA_POSTGRES_PASSWORD', () => rand(18));
  need('CHATWOOT_SECRET_KEY_BASE', () => randomBytes(64).toString('hex'));
  need('WAHA_API_KEY', () => rand(24));
  need('WAHA_DASHBOARD_PASSWORD', () => rand(12));
  need('CHATWOOT_ADMIN_EMAIL', () => 'admin@ustaad.test');
  // Chatwoot wants upper + lower case, a digit and a symbol
  need('CHATWOOT_ADMIN_PASSWORD', () => `Ustaad-${rand(10)}-9a`);
  if (!getEnv('WAHA_IMAGE') && process.arch === 'arm64') secrets.WAHA_IMAGE = 'devlikeapro/waha:arm';
  if (Object.keys(secrets).length) {
    setEnv(secrets);
    console.log(`  ✓ wrote ${Object.keys(secrets).join(', ')}`);
  } else console.log('  • all set');

  step('starting Chatwoot, WAHA, Postgres, Redis and n8n (first run takes a few minutes)');
  sh(['compose', '--profile', 'whatsapp', 'up', '-d']);
  const cwPort = getEnv('CHATWOOT_PORT') ?? '3011';
  const wahaPort = getEnv('WAHA_PORT') ?? '3012';
  const CW = `http://localhost:${cwPort}`;
  const WAHA = `http://localhost:${wahaPort}`;
  await waitFor('chatwoot', `${CW}/api`);
  await waitFor('waha', `${WAHA}/ping`);
  console.log('  ✓ up');

  step('Chatwoot account and admin');
  const rb = readFileSync(path.join(ROOT, 'scripts/whatsapp/bootstrap-chatwoot.rb'), 'utf8');
  const out = sh(
    ['compose', 'exec', '-T', '-e', `BOOT_ADMIN_EMAIL=${getEnv('CHATWOOT_ADMIN_EMAIL')}`, '-e', `BOOT_ADMIN_PASSWORD=${getEnv('CHATWOOT_ADMIN_PASSWORD')}`,
      'chatwoot', 'bundle', 'exec', 'rails', 'runner', rb],
    { quiet: true },
  );
  const ACCOUNT = Number(/^CHATWOOT_ACCOUNT_ID=(\d+)/m.exec(out)?.[1]);
  const TOKEN = /^CHATWOOT_API_TOKEN=(\S+)/m.exec(out)?.[1];
  if (!ACCOUNT || !TOKEN) throw new Error('Chatwoot bootstrap printed no token (docker compose logs chatwoot)');
  setEnv({ CHATWOOT_ACCOUNT_ID: ACCOUNT, CHATWOOT_API_TOKEN: TOKEN });
  console.log(`  ✓ account #${ACCOUNT}, admin ${getEnv('CHATWOOT_ADMIN_EMAIL')}`);

  const cw = async <T = any>(method: string, p: string, body?: unknown): Promise<T> => {
    const res = await fetch(`${CW}/api/v1/accounts/${ACCOUNT}${p}`, {
      method,
      headers: { 'content-type': 'application/json', api_access_token: TOKEN },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Chatwoot ${method} ${p} -> ${res.status} ${text.slice(0, 300)}`);
    return (text ? JSON.parse(text) : null) as T;
  };

  step('Chatwoot inbox + agent bot');
  const inboxes = await cw<{ payload: any[] }>('GET', '/inboxes');
  let inbox = inboxes.payload.find((i) => i.name === INBOX_NAME);
  if (!inbox) {
    inbox = await cw('POST', '/inboxes', { name: INBOX_NAME, channel: { type: 'api', webhook_url: '' } });
    console.log(`  ✓ created inbox #${inbox.id}`);
  } else console.log(`  • inbox exists #${inbox.id}`);
  const identifier: string = inbox.inbox_identifier ?? inbox.channel?.identifier ?? '';

  const bots = await cw<any[]>('GET', '/agent_bots');
  let bot = bots.find((b) => b.name === BOT_NAME);
  if (!bot) {
    bot = await cw('POST', '/agent_bots', { name: BOT_NAME, description: 'Ustaad AI tutor (n8n → Ustaad API)', outgoing_url: N8N_HOOK });
    console.log(`  ✓ created agent bot #${bot.id}`);
  } else if (bot.outgoing_url !== N8N_HOOK) {
    bot = await cw('PATCH', `/agent_bots/${bot.id}`, { outgoing_url: N8N_HOOK });
    console.log(`  ✓ updated agent bot #${bot.id}`);
  } else console.log(`  • agent bot exists #${bot.id}`);
  let botToken: string = bot.access_token ?? '';
  if (!botToken) botToken = (await cw('GET', `/agent_bots/${bot.id}`)).access_token ?? '';
  if (!botToken) throw new Error('Chatwoot returned no agent bot token');
  await cw('POST', `/inboxes/${inbox.id}/set_agent_bot`, { agent_bot: bot.id });
  console.log('  ✓ bot connected to the inbox (new conversations start "pending" = bot answers)');
  setEnv({ CHATWOOT_INBOX_ID: inbox.id, CHATWOOT_INBOX_IDENTIFIER: identifier, CHATWOOT_BOT_TOKEN: botToken });

  step('WAHA session + Chatwoot app');
  const KEY = getEnv('WAHA_API_KEY')!;
  const waha = async <T = any>(method: string, p: string, body?: unknown) => {
    const res = await fetch(`${WAHA}${p}`, {
      method,
      headers: { 'content-type': 'application/json', 'X-Api-Key': KEY },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data: any = text;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      /* plain text */
    }
    if (!res.ok && res.status !== 404) throw new Error(`WAHA ${method} ${p} -> ${res.status} ${text.slice(0, 300)}`);
    return { status: res.status, data: data as T };
  };
  const s = await waha('GET', `/api/sessions/${SESSION}`);
  if (s.status === 404) {
    await waha('POST', '/api/sessions', { name: SESSION, start: true, config: { metadata: { app: 'ustaad' } } });
    console.log(`  ✓ created session "${SESSION}"`);
  } else {
    console.log(`  • session "${SESSION}" exists (${s.data?.status})`);
    if (s.data?.status === 'STOPPED' || s.data?.status === 'FAILED') await waha('POST', `/api/sessions/${SESSION}/start`);
  }
  const appConfig = {
    session: SESSION,
    app: 'chatwoot',
    enabled: true,
    config: {
      url: 'http://chatwoot:3000',
      accountId: ACCOUNT,
      accountToken: TOKEN,
      inboxId: Number(inbox.id),
      inboxIdentifier: identifier,
      locale: 'en-US',
      linkPreview: 'OFF',
      // a resolved chat starts a new (pending) conversation, so the bot answers again after a human is done
      conversations: { sort: 'activity_newest', status: ['open', 'pending'], markAsRead: true },
    },
  };
  const apps = await waha<any[]>('GET', `/api/apps?session=${SESSION}`);
  const existing = (apps.data ?? []).find((a) => a.app === 'chatwoot');
  const appId = existing?.id ?? APP_ID;
  if (existing) await waha('PUT', `/api/apps/${appId}`, { ...appConfig, id: appId });
  else await waha('POST', '/api/apps', { ...appConfig, id: appId });
  console.log(`  ✓ WAHA Chatwoot app "${appId}"`);
  // replies written in Chatwoot (by the bot or a person) go to WAHA, which sends them on WhatsApp
  await cw('PATCH', `/inboxes/${inbox.id}`, { channel: { webhook_url: `http://waha:3000/webhooks/chatwoot/${SESSION}/${appId}` } });
  console.log('  ✓ inbox webhook → WAHA');

  step('n8n workflow "Ustaad · WhatsApp tutor"');
  sh(['compose', 'up', '-d', '--force-recreate', 'n8n'], { quiet: true }); // picks up CHATWOOT_BOT_TOKEN
  await waitFor('n8n', 'http://localhost:5678/healthz');
  sh(['compose', 'exec', '-T', 'n8n', 'n8n', 'import:workflow', '--input=/workflows/ustaad-whatsapp.json'], { quiet: true });
  sh(['compose', 'exec', '-T', 'n8n', 'n8n', 'publish:workflow', `--id=${WORKFLOW_ID}`], { quiet: true });
  sh(['compose', 'restart', 'n8n'], { quiet: true }); // production webhooks register on start
  await waitFor('n8n', 'http://localhost:5678/healthz');
  console.log('  ✓ imported and published');

  const after = await waha('GET', `/api/sessions/${SESSION}`);
  const me = after.data?.me?.id ? String(after.data.me.id).replace(/@.*/, '') : null;
  if (me && !getEnv('WHATSAPP_BOT_NUMBER')) setEnv({ WHATSAPP_BOT_NUMBER: me });
  console.log(`
✓ WhatsApp stack ready. WhatsApp session: ${after.data?.status}${me ? ` (+${me})` : ''}

${after.data?.status === 'WORKING' ? '' : `Next: link the bot's phone (use a spare SIM, not your personal number):
  1. Open ${WAHA}/dashboard  (user ${getEnv('WAHA_DASHBOARD_USERNAME') ?? 'admin'}, password WAHA_DASHBOARD_PASSWORD in .env;
     on first visit add the server ${WAHA} with API key WAHA_API_KEY from .env)
  2. Session "${SESSION}" → QR → on the phone: WhatsApp → Linked devices → Link a device → scan
  3. Run pnpm whatsapp:setup again: it saves the number as WHATSAPP_BOT_NUMBER
`}Then restart the API (pnpm dev) so "Connect WhatsApp" shows on the dashboard.
Chatwoot inbox: ${CW}  (${getEnv('CHATWOOT_ADMIN_EMAIL')} / CHATWOOT_ADMIN_PASSWORD in .env)`);
}

main().catch((err) => {
  console.error(`\n✗ whatsapp setup failed: ${(err as Error).message}`);
  process.exit(1);
});
