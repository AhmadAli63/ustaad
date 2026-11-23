# Ustaad

AI study portal: pick your university → department → degree → semester → courses → teacher, and get that teacher's
past papers and notes, semantic search, an AI tutor with citations, n8n study-plan automation, ranked resources, and
**live AI Teacher lessons** (LiveKit + LemonSlice avatar + Cartesia voice clone, consent-first).

> Status: under construction. See [`docs/PROGRESS.md`](docs/PROGRESS.md).

## Repo layout

| Path | What |
|---|---|
| `apps/web` | Next.js (App Router) frontend, :3000 |
| `apps/api` | Express API, all business logic + AI pipelines, :4000 |
| `apps/agent` | LiveKit AI Teacher agent (standalone npm package, deploys with `lk agent`) |
| `packages/shared` | zod schemas + types shared by web and api |
| `n8n/workflows` | importable n8n workflow JSON |
| `scripts` | `setup-indexes.ts`, `seed.ts` |
| `docs` | progress, decisions, architecture, demo scripts |

## Quick start (local)

Requirements: Node 24+, pnpm 10, Docker.

```bash
cp .env.example .env            # fill keys you have; everything is optional at boot
pnpm install
pnpm agent:install              # the agent has its own npm lockfile
docker compose up -d            # MongoDB Atlas Local (host port 27018) + n8n (:5678)
pnpm setup:indexes              # creates vector + full-text search indexes (idempotent)
pnpm dev                        # web :3000 + api :4000
```

Check `http://localhost:4000/api/health`: it reports the DB, the search indexes, and which services are configured.

> **Port 27018?** The container publishes on 27018 so it never collides with a local `mongod` on 27017
> (which lacks Atlas Search). Change it with `MONGO_PORT`.

## Environment variables

See [`.env.example`](.env.example). Every external service is optional: when a key is missing the feature shows
"Not configured: add `X` to .env" and the rest of the app keeps working.

## Quality gate

```bash
pnpm typecheck && pnpm lint && pnpm test
```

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
Fallbacks: no LemonSlice key or no photo → voice-only lesson; no cloned voice → `CARTESIA_DEFAULT_VOICE_ID`;
no Cartesia key → LiveKit Inference stock voice. See [`docs/MANUAL-TESTS.md`](docs/MANUAL-TESTS.md).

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
