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
