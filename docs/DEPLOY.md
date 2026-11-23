# Deploying Ustaad

Target: **Vercel** (web) · **Render** (API, optionally n8n) · **MongoDB Atlas M0** (DB) · **LiveKit Cloud** (agent).
Not verified against live accounts from this repo (no credentials here) — follow in order and check each health step.

## 1. MongoDB Atlas
1. Create a free **M0** cluster, a database user, and allow access from Render (0.0.0.0/0 for the pilot).
2. Copy the SRV string into `MONGODB_URI` (database name `ustaad`), e.g. `mongodb+srv://user:pass@cluster.x.mongodb.net/ustaad`.
3. From your machine: `MONGODB_URI=<atlas uri> pnpm setup:indexes` — creates `chunk_vector` (vectorSearch,
   `numDimensions` = `EMBEDDING_DIMENSIONS`) and `chunk_text` (Atlas Search). If the driver call is refused on your
   tier, create them in the Atlas UI (Search → Create index → JSON editor) with the definitions in
   `apps/api/src/db/indexes.ts`. M0 allows 3 search indexes; Ustaad uses 2.
4. `MONGODB_URI=<atlas uri> pnpm seed` for the pilot data.

## 2. API on Render
Use the blueprint `render.yaml` (New → Blueprint) or a Web Service with:
- Build: `corepack enable && pnpm install --frozen-lockfile && pnpm --filter @ustaad/shared build && pnpm --filter @ustaad/api build`
- Start: `node apps/api/dist/server.js` · Health check path: `/api/health` · Node 24
- Env: everything in `.env.example` that you use, plus `NODE_ENV=production`, `WEB_URL=https://<your-app>.vercel.app`,
  `API_URL=https://<api>.onrender.com`, long random `JWT_SECRET` and `INTERNAL_API_KEY`.
- Cloudinary is **required** in production (local-disk storage is dev-only).
- Cookies: in production the session cookie is `SameSite=None; Secure`, so web and API can live on different domains.
  CORS allows exactly `WEB_URL` (comma-separate several origins if needed).

## 3. Web on Vercel
- Import the repo; **Root Directory** `apps/web`; framework Next.js.
- Install command: `pnpm install` (Vercel installs from the monorepo root).
- Build command: `cd ../.. && pnpm --filter @ustaad/shared build && pnpm --filter @ustaad/web build`
- Env: `NEXT_PUBLIC_API_URL=https://<api>.onrender.com`.
- `apps/agent` is not part of the pnpm workspace and is never built by Vercel/Render.

## 4. AI Teacher agent on LiveKit Cloud
```bash
cd apps/agent
lk cloud auth
lk agent create            # first deploy, builds ./Dockerfile
lk agent deploy            # later deploys
```
Secrets (via `lk agent` secrets commands or the dashboard): `LIVEKIT_AGENT_NAME=ustaad-teacher`,
`USTAAD_API_URL=https://<api>.onrender.com`, `INTERNAL_API_KEY` (same as the API), `ANAM_API_KEY` and/or
`LEMONSLICE_API_KEY`, `FISH_API_KEY` (`FISH_TTS_MODEL=s2.1-pro-free`) and/or `CARTESIA_API_KEY`, `LLM_PROVIDER`, `GOOGLE_API_KEY` or `OPENAI_API_KEY`,
`AGENT_LLM_MODEL`, `AGENT_STT_MODEL`, `LESSON_MAX_MINUTES`. The API needs the same project's `LIVEKIT_URL`,
`LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`.
Free Build plan: 1 deployment, 5 concurrent sessions, 1,000 agent minutes/month (Admin → Usage tracks lesson minutes).

## 5. n8n (optional)
Render → New Web Service → Docker image `n8nio/n8n:latest`, port 5678, a persistent disk at `/home/node/.n8n`, env:
`N8N_ENCRYPTION_KEY`, `GENERIC_TIMEZONE=Asia/Karachi`, `USTAAD_API_URL=https://<api>.onrender.com`,
`INTERNAL_API_KEY`, `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`, `WEBHOOK_URL=https://<n8n>.onrender.com/`.
Import the four files from `n8n/workflows/` in the editor (… → Import from file), publish them, then set
`N8N_BASE_URL=https://<n8n>.onrender.com` on the API. Skip this section to use the built-in cron fallback.

## 6. Smoke check
`GET https://<api>/api/health` shows `db: connected`, both indexes `READY`, and which services are configured.
Then log in on the Vercel URL, search, ask the tutor, and start a 5-minute lesson.
