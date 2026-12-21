# Project Submission Report: Ustaad

**Ustaad** (اُستاد, "teacher") is an AI study portal for university students. A student picks their
university, department, degree, semester, courses and the teacher for each course. They then get a hub per course
with that teacher's past papers, notes, quizzes and assignments, plus AI features: semantic search, an AI tutor
(web and WhatsApp), automated study plans (n8n) and live video lessons from an AI avatar of the teacher, speaking in
a copy of their voice.

## 1. Group Member 1 Details

- **Full Name:** Ahmad Ali
- **Student ID:** FA24-BSE-012
- **Mobile Number:** ______________

## 2. Group Member 2 Details (if applicable)

- **Full Name:** Abdul Kareem
- **Student ID:** FA24-BSE-123
- **Mobile Number:** ______________

## 3. GitHub Repository Link

https://github.com/AhmadAli63/ustaad (public repository)

## 4. Project Demonstration Video and Thumbnail

- **Video (Google Drive, anyone with the link):** ______________
- **Thumbnail:** attached below (1280x720, generated with Google Gemini)

## 5. Installation and Execution Instructions

### Prerequisites

- Node.js 24 or newer
- pnpm 10 (`corepack enable`, or `npm i -g pnpm`)
- Docker Desktop (runs MongoDB Atlas Local, n8n and, optionally, the WhatsApp stack)
- API keys for the services you want to use (see section 6). Every key is optional at boot: a missing key shows
  "Not configured" in the UI instead of crashing.

### Steps

```bash
# 1. Get the code
git clone https://github.com/AhmadAli63/ustaad.git
cd ustaad

# 2. Environment files: copy the examples, then fill in your keys
cp .env.example .env
cp apps/web/.env.example apps/web/.env.local
cp apps/agent/.env.example apps/agent/.env.local

# 3. Install dependencies
pnpm install            # web, api, shared package
pnpm agent:install      # the live-lesson agent has its own npm lockfile

# 4. Start the database and n8n (MongoDB on port 27018, n8n on 5678)
docker compose up -d

# 5. Create the vector and full-text search indexes, then load demo data
pnpm setup:indexes
pnpm seed

# 6. Run the website and the API
pnpm dev                # web: http://localhost:3000   api: http://localhost:4000

# 7. (Optional) Run the AI Teacher agent for live lessons, in a second terminal
pnpm agent:dev
```

Demo logins (password `Password123!`): `student@demo.local`, `moderator@demo.local`, `admin@demo.local`.
`http://localhost:4000/api/health` shows the database, search indexes and which services are configured.

### Optional: WhatsApp AI tutor

```bash
docker compose --profile whatsapp up -d   # WAHA (:3012), Chatwoot (:3011), Postgres, Redis
pnpm whatsapp:setup                       # creates the Chatwoot inbox/bot, wires n8n, fills .env
```

Then scan the QR code in the WAHA dashboard with the bot's WhatsApp number. Students link their account from the
dashboard with a one-time code. Full guide: `docs/WHATSAPP.md`.

### Tests

```bash
pnpm test        # API (vitest), web and agent unit tests
pnpm typecheck
pnpm e2e         # Playwright smoke test (needs the app running)
```

## 6. Environment Variables

`.env`, `.env.local` and every other secrets file are git-ignored. Only the `*.env.example` templates (no real
values) are committed.

### Root `.env` (API and scripts)

| Variable | Purpose |
|---|---|
| `NODE_ENV` | `development` or `production` |
| `WEB_URL`, `API_URL` | Public URLs of the website and API (CORS, links, OAuth redirects) |
| `JWT_SECRET` | Signs login session tokens |
| `INTERNAL_API_KEY` | Shared secret that n8n and the lesson agent use to call the API's internal routes |
| `ALLOWED_EMAIL_DOMAINS` | Optional: restrict sign-up to university email domains |
| `MONGODB_URI` | MongoDB connection string (Atlas Local in Docker, or MongoDB Atlas in production) |
| `MONGODB_URI_TEST` | Separate database used by the test suite |
| `LLM_PROVIDER` | `google` (Gemini) or `openai` |
| `GOOGLE_GENERATIVE_AI_API_KEY` / `OPENAI_API_KEY` | Key for the chosen LLM provider |
| `LLM_MODEL`, `LLM_VISION_MODEL` | Chat model, and the model that reads photographed papers (OCR) |
| `EMBEDDING_PROVIDER`, `EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS` | Embedding model for semantic search (e.g. `google`, `gemini-embedding-001`, `768`) |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | File storage for uploads, teacher photos and voice samples |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVEKIT_AGENT_NAME` | LiveKit Cloud real-time rooms for live lessons |
| `LESSON_MAX_MINUTES`, `LESSON_DAILY_MINUTES_PER_STUDENT` | Length and daily cap of live lessons |
| `AVATAR_PROVIDER` | `auto`, `anam` or `lemonslice` |
| `ANAM_API_KEY`, `ANAM_AVATAR_MODEL` | Anam video avatar (free plan) |
| `LEMONSLICE_API_KEY` | LemonSlice video avatar (alternative) |
| `VOICE_PROVIDER` | `auto`, `elevenlabs`, `fishaudio` or `cartesia` |
| `FISH_API_KEY`, `FISH_TTS_MODEL`, `FISH_DEFAULT_VOICE_ID` | Fish Audio text-to-speech and free voice copy (`s2.1-pro-free`) |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_TTS_MODEL`, `ELEVENLABS_DEFAULT_VOICE_ID` | ElevenLabs voice cloning and TTS (alternative) |
| `CARTESIA_API_KEY`, `CARTESIA_DEFAULT_VOICE_ID` | Cartesia voice cloning and TTS (alternative) |
| `N8N_BASE_URL`, `N8N_WEBHOOK_INGEST`, `N8N_WEBHOOK_PLAN` | n8n workflow webhooks (empty = built-in node-cron fallback) |
| `N8N_ENCRYPTION_KEY` | Encrypts credentials stored inside n8n |
| `WHATSAPP_BOT_NUMBER` | The bot's WhatsApp number; enables "Connect WhatsApp" |
| `CHATWOOT_*` (admin email/password, secret key base, account, inbox, API and bot tokens) | Chatwoot inbox that carries WhatsApp conversations; filled in by `pnpm whatsapp:setup` |
| `WA_POSTGRES_PASSWORD` | Chatwoot's Postgres database |
| `WAHA_API_KEY`, `WAHA_DASHBOARD_USERNAME`, `WAHA_DASHBOARD_PASSWORD`, `WAHA_IMAGE` | WAHA WhatsApp gateway |
| `YOUTUBE_API_KEY` | YouTube Data API: finds and ranks study playlists |
| `RESEND_API_KEY`, `EMAIL_FROM` | Sends emails (in development they are printed to the console) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | "Continue with Google" sign-in |
| `TUTOR_DAILY_MESSAGES` | Daily AI tutor message limit per student |
| `SEED_UNIVERSITY_NAME`, `SEED_UNIVERSITY_EMAIL_DOMAIN` | Demo data created by `pnpm seed` |

### `apps/web/.env.local`

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_API_URL` | Browser-visible URL of the API |

### `apps/agent/.env.local` (AI Teacher agent)

| Variable | Purpose |
|---|---|
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVEKIT_AGENT_NAME` | Connects the agent worker to LiveKit Cloud |
| `USTAAD_API_URL`, `INTERNAL_API_KEY` | Where the agent fetches lesson context and saves transcripts |
| `ANAM_API_KEY`, `ANAM_AVATAR_MODEL`, `LEMONSLICE_API_KEY` | Video avatar provider |
| `FISH_API_KEY`, `FISH_TTS_MODEL`, `FISH_DEFAULT_VOICE_ID` | Teacher's voice (Fish Audio) |
| `ELEVENLABS_*`, `CARTESIA_*` | Alternative voice providers |
| `LLM_PROVIDER`, `GOOGLE_API_KEY`, `OPENAI_API_KEY`, `AGENT_LLM_MODEL` | The lesson's language model |
| `AGENT_STT_MODEL` | Speech-to-text for the student's voice (e.g. `deepgram/nova-3` via LiveKit Inference) |
| `LESSON_MAX_MINUTES` | Lesson length limit |

## 7. Live Deployment Link

Optional: not deployed. The project runs locally by following section 5. A Render blueprint (`render.yaml`) is included for deployment.

## 8. Technology Stack

| Technology | Purpose |
|---|---|
| **TypeScript** | One language across web, API, agent and scripts |
| **pnpm workspaces** | Monorepo: `apps/web`, `apps/api`, `apps/agent`, `packages/shared` |
| **Next.js 16 (App Router), React** | Website / student and teacher dashboards |
| **Tailwind CSS, Radix UI, lucide-react, sonner** | Styling, accessible UI components, icons, toasts |
| **react-markdown, remark-gfm, Recharts** | Rendering tutor answers; progress charts |
| **Express** | REST API with all business logic and AI pipelines |
| **zod** | Request validation and schemas shared by web and API |
| **MongoDB (Atlas / Atlas Local) + Mongoose** | Database, Atlas Vector Search and full-text search |
| **JWT, bcryptjs, helmet, express-rate-limit, cookie-parser, cors** | Authentication and API security |
| **Vercel AI SDK (`ai`, `@ai-sdk/google`, `@ai-sdk/openai`, `@ai-sdk/react`)** | Streaming AI tutor chat, structured output, provider switching |
| **Google Gemini** | LLM for tutor, quizzes, topic tagging, OCR of photographed papers; `gemini-embedding-001` embeddings |
| **Hybrid search (vector + keyword, Reciprocal Rank Fusion)** | Semantic search over past papers and notes |
| **unpdf, mammoth, jszip, sharp, multer** | Reading PDFs, Word and PowerPoint files and images on upload |
| **Cloudinary** | File storage (papers, teacher photos, voice samples) |
| **n8n + node-cron** | Workflow automation: ingestion, self-rebalancing study plans, nightly resource ranking, weekly reports |
| **LiveKit Cloud + LiveKit Agents (JS), livekit-client, @livekit/components-react** | Real-time, interruptible live video lessons |
| **Anam** | Video avatar of the teacher from one consented photo |
| **Fish Audio (`s2.1-pro-free`), @msgpack/msgpack** | Teacher's voice copied from a consented sample (zero-shot, free) |
| **ElevenLabs / Cartesia / LemonSlice** | Optional alternative voice and avatar providers |
| **Deepgram (via LiveKit Inference)** | Speech-to-text of the student during lessons |
| **WAHA + Chatwoot + n8n** | Self-hosted WhatsApp AI tutor; students link their account with a code |
| **YouTube Data API** | Finds and ranks study playlists per course |
| **Resend** | Transactional email |
| **pino** | Structured logging |
| **Docker / Docker Compose** | Local MongoDB, n8n and WhatsApp stack |
| **Vitest, Supertest, Playwright** | Unit, API and end-to-end tests |
| **ESLint, Prettier** | Linting and formatting |
| **Render (`render.yaml`), Vercel, LiveKit Cloud agents** | Deployment targets |
