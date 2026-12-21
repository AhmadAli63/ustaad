# Ustaad

**Ustaad** (اُستاد, "teacher / mentor") is an AI study portal. A student picks university → department → degree →
semester → courses → the teacher for each course, and gets a hub per course with that teacher's past papers, notes,
quizzes and assignments, plus four AI features:

1. **Semantic search**: hybrid vector + keyword search (Reciprocal Rank Fusion) with query intent parsing, similar
   questions across years, and topic frequency.
2. **AI tutor**: streaming RAG chat with citations, Explain / Solve / Quiz me / Exam prep modes, interactive quizzes.
3. **Workflow automation (n8n)**: upload ingestion, study plans that rebalance themselves, nightly resource
   ranking, weekly reports, with a `node-cron` fallback.
4. **AI Teacher live lessons**: a live, interruptible video lesson from an AI avatar of the teacher (LemonSlice,
   from one consented photo) speaking in a clone of their voice (Cartesia), running on LiveKit Agents.

Progress: [`docs/PROGRESS.md`](docs/PROGRESS.md) · decisions: [`docs/DECISIONS.md`](docs/DECISIONS.md) ·
architecture: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) · demos: [`docs/DEMO.md`](docs/DEMO.md),
[`docs/DEMO-50.md`](docs/DEMO-50.md) · deploy: [`docs/DEPLOY.md`](docs/DEPLOY.md) · manual lesson tests:
[`docs/MANUAL-TESTS.md`](docs/MANUAL-TESTS.md).

## Repo layout

| Path | What |
|---|---|
| `apps/web` | Next.js (App Router) + Tailwind + shadcn-style UI, :3000 |
| `apps/api` | Express API: all business logic + AI pipelines, :4000 |
| `apps/agent` | LiveKit AI Teacher agent (standalone npm package, deploys with `lk agent`) |
| `packages/shared` | zod schemas + types shared by web and api |
| `n8n/workflows` | importable n8n workflow JSON |
| `scripts` | `setup-indexes.ts`, `seed.ts`, `seed-data.ts` (edit teacher names here), `sample-content.ts` |
| `e2e` | Playwright smoke test |

## Accounts you need

Everything is optional at boot. Missing keys show "Not configured: add `X` to .env" in the UI.

| Service | Plan | Used for |
|---|---|---|
| [LiveKit Cloud](https://cloud.livekit.io) | Free "Build" | Live lessons + agent hosting |
| [LiveKit CLI `lk`](https://docs.livekit.io/home/cli/) | `brew install livekit-cli`, then `lk cloud auth` | Running/deploying the agent |
| [Anam](https://lab.anam.ai/register) | **Free** (30 min/month, 3-min sessions, non-commercial) | Video avatar from the teacher's photo (default) |
| [ElevenLabs](https://elevenlabs.io/app/settings/api-keys) (if you have it) | Starter+ for voice cloning via API | Voice clone + TTS (preferred when its key is set) |
| [Fish Audio](https://fish.audio/app/developers/get-started/) | **Free** API model `s2.1-pro-free` ($0). The free API can't save clones, so Ustaad sends the teacher's consented sample as a reference clip on each request (zero-shot copy, automatic). A clone made on the website can still be pasted by ID | Voice copy + TTS |
| [LemonSlice](https://lemonslice.com) (alternative) | From $8/mo | Video avatar from the teacher's photo |
| [Cartesia](https://play.cartesia.ai) (alternative) | Pro ($5/mo): free plan has no cloning | Voice clone + TTS |
| [Google AI Studio](https://aistudio.google.com/apikey) **or** [OpenAI](https://platform.openai.com/api-keys) | API key | LLM + embeddings |
| [Cloudinary](https://cloudinary.com) | Free | File storage (required in production) |
| [MongoDB Atlas](https://www.mongodb.com/atlas) | Free M0 (prod) / Docker locally | Database + vector search |
| [Google Cloud](https://console.cloud.google.com/apis/library/youtube.googleapis.com) | YouTube Data API v3 key | Playlist discovery |
| [Resend](https://resend.com) (optional) | Free | Emails (dev: printed to the API console) |
| [Google OAuth client](https://console.cloud.google.com/apis/credentials) (optional) | Free | "Continue with Google" (redirect URI `<API_URL>/api/auth/google/callback`) |

## Quick start (local, ~15 minutes)

Requirements: Node 24+, pnpm 10 (`npm i -g pnpm` or `corepack enable`), Docker.

```bash
git clone <repo> ustaad && cd ustaad
cp .env.example .env            # add the keys you have
pnpm install
pnpm agent:install              # the agent has its own npm lockfile
docker compose up -d            # MongoDB Atlas Local (host port 27018) + n8n (:5678)
pnpm setup:indexes              # vector + full-text search indexes (idempotent; waits until READY)
pnpm seed                       # demo university, courses, users, synthetic sample papers
pnpm dev                        # web http://localhost:3000 + api http://localhost:4000
```

Log in as `student@demo.local`, `moderator@demo.local` or `admin@demo.local` (password `Password123!`).
`http://localhost:4000/api/health` shows the DB, the search indexes and which services are configured.
After adding AI keys, run `pnpm seed --reingest` so the sample material gets embeddings and AI topics.

> **Port 27018?** The container publishes on 27018 so it never collides with a local `mongod` on 27017 (which
> lacks Atlas Search). Change it with `MONGO_PORT` and `MONGODB_URI`.
>
> **First boot of atlas-local:** its search process can take a minute; `pnpm setup:indexes` waits for it.

## Environment variables

All variables are listed with comments in [`.env.example`](.env.example) (root, read by the API and scripts),
[`apps/web/.env.example`](apps/web/.env.example) (`NEXT_PUBLIC_API_URL`) and
[`apps/agent/.env.example`](apps/agent/.env.example). Key ones:

| Variable | Notes |
|---|---|
| `MONGODB_URI` | `mongodb://localhost:27018/ustaad?directConnection=true` locally, Atlas SRV in production |
| `LLM_PROVIDER`, `GOOGLE_GENERATIVE_AI_API_KEY` / `OPENAI_API_KEY`, `LLM_MODEL` | Tutor, classification, OCR, plans |
| `EMBEDDING_PROVIDER`, `EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS` | Must match the vector index (1536 for `text-embedding-3-small`; 768 for Gemini with reduced output) |
| `INTERNAL_API_KEY` | Shared secret for n8n and the agent → `/internal/*` |
| `LIVEKIT_*`, `LEMONSLICE_API_KEY`, `CARTESIA_*` | Live lessons |
| `LESSON_MAX_MINUTES`, `LESSON_DAILY_MINUTES_PER_STUDENT` | Cost guards |
| `N8N_BASE_URL` | Empty = in-process cron fallback |
| `ALLOWED_EMAIL_DOMAINS` | Restrict signups to university emails |

## Running each app

| Command | What |
|---|---|
| `pnpm dev` | API (tsx watch) + web (next dev) |
| `pnpm --filter @ustaad/api dev` / `pnpm --filter @ustaad/web dev` | One app |
| `pnpm agent:dev` | The AI Teacher agent (needs `apps/agent/.env.local`) |
| `pnpm build` | Production builds of shared, api, web |
| `pnpm seed [--reingest]`, `pnpm setup:indexes` | Data + indexes |
| `pnpm check:services` | Read-only check of every configured key (LLM, embeddings, Cloudinary, LiveKit, Anam, ElevenLabs, Fish, YouTube) |

## Testing

```bash
pnpm typecheck && pnpm lint && pnpm test     # quality gate (API tests use the atlas-local container, DB ustaad_test_*)
pnpm e2e                                     # Playwright smoke: signup → onboarding → search → tutor (stream mocked)
```

AI calls are mocked in tests (fake embedding model + scripted language model); no paid API is called.
Live audio/video is covered by [`docs/MANUAL-TESTS.md`](docs/MANUAL-TESTS.md).

## AI Teacher agent (LiveKit)

The agent in `apps/agent` is a standalone npm package (no workspace imports) so it can deploy on its own.

```bash
cd apps/agent
cp .env.example .env.local      # LIVEKIT_*, USTAAD_API_URL, INTERNAL_API_KEY, LEMONSLICE_API_KEY, CARTESIA_API_KEY, GOOGLE_API_KEY/OPENAI_API_KEY
npm install
lk cloud auth                   # once: links the LiveKit CLI to your project
lk agent dev                    # or: npm run dev — prints an Agent Console link to test without the web app
```

Deploy to LiveKit Cloud (free Build plan: 1 agent deployment, 1,000 agent minutes/month):

```bash
cd apps/agent
lk agent create                 # first time: registers the agent and builds from ./Dockerfile
lk agent update-secrets --secrets-file .env.local   # check `lk agent --help` for the current secrets command
lk agent deploy                 # later releases
```

`USTAAD_API_URL` must be reachable from LiveKit Cloud (your Render URL, or a tunnel in development).
Providers: video avatar = **Anam** (default, free plan) or LemonSlice; voice = **ElevenLabs**, **Fish Audio**
(`s2.1-pro-free`) or Cartesia. Choose with `AVATAR_PROVIDER` / `VOICE_PROVIDER` (`auto` picks whichever key is set, preferring the free
ones). Fallbacks: no video provider → voice-only lesson with the photo; no cloned voice → the provider's default voice
→ LiveKit Inference stock voice. **Anam's free plan caps sessions at 3 minutes: set `LESSON_MAX_MINUTES=3`.** See [`docs/MANUAL-TESTS.md`](docs/MANUAL-TESTS.md).

## Workflow automation (n8n)

n8n triggers and schedules the workflows; the API does the work at `/internal/workflows/*` (guarded by
`x-internal-key`). Every run is logged as a `WorkflowRun` (Admin → Workflow runs).

| File | Trigger | Calls |
|---|---|---|
| `ustaad-ingest.json` | Webhook `POST /webhook/ustaad-ingest` (API calls it after an upload) | `/internal/workflows/ingest/:materialId` (5 min timeout, 3 tries) → notify admins on failure |
| `ustaad-plan.json` | Webhook `POST /webhook/ustaad-plan` | `/internal/workflows/plan/:userId` |
| `ustaad-nightly.json` | Daily 02:00 Asia/Karachi (+ "Run now") | rank-resources → replan-sweep |
| `ustaad-weekly-report.json` | Sunday 18:00 (+ "Run now") | weekly-report |

Set up once:

```bash
docker compose up -d n8n                       # http://localhost:5678 — create the owner account on first visit
for f in ustaad-ingest ustaad-plan ustaad-nightly ustaad-weekly-report; do
  docker compose exec n8n n8n import:workflow --input=/workflows/$f.json
done
for id in UstaadIngest0001 UstaadPlan000001 UstaadNightly001 UstaadWeekly0001; do
  docker compose exec n8n n8n publish:workflow --id=$id
done
docker compose restart n8n
```

The container gets `USTAAD_API_URL` (default `http://host.docker.internal:4000`) and `INTERNAL_API_KEY` from
your shell/`.env`; they must match the API's `INTERNAL_API_KEY`. Run a scheduled workflow on demand from the n8n
editor ("Run now" node), or from the CLI:
`docker compose exec -e N8N_RUNNERS_BROKER_PORT=5690 n8n n8n execute --id=UstaadNightly001`.

**Without n8n:** leave `N8N_BASE_URL` empty and the API runs the same jobs in-process with `node-cron`
(nightly 02:00, Sunday 18:00) and handles upload/plan triggers directly. If n8n is configured but unreachable,
the API falls back to running the workflow in-process.

## WhatsApp tutor (WAHA + Chatwoot + n8n)

Students can ask the tutor on WhatsApp: WhatsApp ⇄ **WAHA** ⇄ **Chatwoot** (shared inbox; staff can take over) →
agent bot → **n8n** (`ustaad-whatsapp.json`) → `POST /internal/whatsapp/inbound` → reply back the same way. A student
links their number once with a 6-digit code from Dashboard → **Connect WhatsApp**. One command sets up the whole
stack locally (free, Docker):

```bash
pnpm whatsapp:setup      # then scan the QR in the WAHA dashboard (http://localhost:3012/dashboard)
```

Full guide, commands and troubleshooting: [`docs/WHATSAPP.md`](docs/WHATSAPP.md).

## Deploying

See [`docs/DEPLOY.md`](docs/DEPLOY.md): Vercel (web), Render (`render.yaml`, API), MongoDB Atlas, LiveKit Cloud
(agent), n8n on Docker/Render. In production the session cookie is `SameSite=None; Secure` and CORS allows only
`WEB_URL`.

## Demo

[`docs/DEMO.md`](docs/DEMO.md) is the 5-minute class demo: student login → course hub → semantic search → tutor with
citations → **live AI lesson with the teacher's avatar** → study plan → n8n executions.

## Responsible AI

Teacher avatars require a versioned consent statement (self or admin-on-behalf), can be withdrawn at any time
(deleting the photo, voice sample and voice copy), and every lesson is labelled "AI-generated · not a recording of
{teacher}". All seeded papers are synthetic and labelled as such.
