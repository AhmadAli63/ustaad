# USTAAD: Full Build Plan (for Claude Code)

> **Note (Dec 2026):** this is the original plan. The finished project uses only free services: Gemini, Anam, Fish Audio, LiveKit, Cloudinary and MongoDB. The paid or unused options in this plan (OpenAI, Cartesia, LemonSlice, ElevenLabs, Resend, YouTube API, Google sign-in) were not kept. See [README.md](README.md) and [docs/DECISIONS.md](docs/DECISIONS.md) for what was built.

> **For the human (Ahmad):** put this file in an empty folder (or your existing project root) as `USTAAD_BUILD_PLAN.md`, fill in the accounts and keys in Section 3, then start Claude Code in that folder and paste:
>
> `Read USTAAD_BUILD_PLAN.md completely, then build the whole project end to end, phase by phase, following every rule in Section 0. Don't stop to ask me questions; log decisions in docs/DECISIONS.md and keep docs/PROGRESS.md updated.`
>
> A project this size usually takes Claude Code more than one session. If it stops, open a new session and paste: `Continue building from docs/PROGRESS.md, following USTAAD_BUILD_PLAN.md.`

---

## 0. Rules for Claude Code (read first, follow throughout)

1. **Work autonomously.** Do not stop to ask questions. When something is unspecified, choose the simplest sensible option, write it down in `docs/DECISIONS.md` (one line each: decision + reason), and continue.
2. **Track progress.** Create `docs/PROGRESS.md` with every phase and task from Section 12 as a checkbox list. Tick items as you finish them. If you run out of context, a new session must be able to resume from this file alone.
3. **SDKs change: verify before you code.** Snippets in this file reflect docs as of November 2026, but packages move fast. Before writing code against **LiveKit Agents (`@livekit/agents`), its plugins, LiveKit frontend components, the Vercel AI SDK (`ai`), Cartesia, LemonSlice or MongoDB Vector Search**, read the installed package's TypeScript types/README and the doc links in Section 14. **The installed version's real API wins over any snippet here.**
4. **Quality gate after every phase:** `pnpm -r typecheck`, `pnpm -r lint`, `pnpm -r test` must pass. Fix failures before starting the next phase.
5. **Every external service is optional at boot.** If a key is missing, the server still starts, the feature shows a clear "Not configured: add `X_API_KEY` to .env" state in the UI, and the rest of the app works. Never crash on a missing key.
6. **No secrets in git.** Only `.env.example` files are committed. Add `.env*` (except `.env.example`) to `.gitignore`.
7. **Never invent real data.** Seed data is clearly labelled as sample/synthetic (e.g. "Sample Midterm (synthetic)"). Never generate fake past papers attributed as real.
8. **TypeScript everywhere, strict mode.** Validate every API input with `zod`.
9. **Commit after each phase** with a clear message (if the folder is a git repo; run `git init` if not).
10. **Keep `README.md` current:** setup, env vars, how to run each app, how to deploy, demo script.

---

## 1. What we are building

**Ustaad** (Urdu for "teacher/mentor") is a web portal where a university student selects their **university → department → degree → semester → courses → teacher for each course**, and gets a hub per course with:

- that teacher's **past papers, notes, quizzes and assignments**, organized by year and exam type;
- **AI semantic search** across all of it;
- an **AI tutor chatbot** that answers from that teacher's material, with citations;
- **AI workflow automation** (n8n) that processes uploads, builds/rebalances study plans, ranks resources and sends weekly reports;
- **ranked learning resources** (YouTube playlists ranked by what helped past students);
- a **personalized study plan** built from the student's goals and free hours;
- **NEW, required by the professor: AI Teacher live lessons.** The teacher's photo and a voice sample are uploaded once. A student picks a topic, and a **live, interactive video lesson** starts in which an AI avatar of that teacher (made from the photo, speaking in a clone of his voice) teaches the topic from his own material. The student can interrupt and ask questions by voice. Built on **LiveKit** (real-time audio/video + LiveKit Agents) with **LemonSlice** (avatar from one photo) and **Cartesia** (voice clone).

Pilot: one university, one department (Computer Science / BS Software Engineering). The data model supports many universities from day one.

---

## 2. Tech stack and repo layout

| Layer | Choice |
|---|---|
| Monorepo | pnpm workspaces, Node.js **24+** (LiveKit Agents for Node needs Node ≥ 24), TypeScript strict |
| Frontend | Next.js (App Router) + React + Tailwind CSS + shadcn/ui |
| Backend | Node.js + Express (TypeScript), REST + one SSE/stream endpoint for chat |
| Database | MongoDB with Mongoose; **MongoDB Vector Search** for embeddings. Local dev: `mongodb/mongodb-atlas-local` Docker image (supports `$vectorSearch` and `$search`). Prod: MongoDB Atlas free M0. |
| AI (app) | Vercel AI SDK (`ai`) with `@ai-sdk/google` (Gemini) **and** `@ai-sdk/openai`, provider chosen by env |
| AI Teacher | LiveKit Cloud + `@livekit/agents` (Node) + `@livekit/agents-plugin-lemonslice` + `@livekit/agents-plugin-cartesia` + an LLM plugin (Google or OpenAI) |
| Automation | n8n (Docker) orchestrating calls to the API's internal workflow endpoints; `node-cron` fallback when n8n isn't configured |
| Files | Cloudinary (photos public; voice samples and documents as authenticated/private assets) |
| Auth | JWT in httpOnly cookie, bcrypt, optional Google OAuth, email verification (Resend, or console log in dev) |
| External APIs | YouTube Data API v3 |
| Tests | Vitest (unit), Supertest (API), Playwright (smoke) |
| Deploy | Vercel (web), Render (api), LiveKit Cloud (agent), MongoDB Atlas (db), n8n on Docker/Render |

```
ustaad/
├─ apps/
│  ├─ web/                 # Next.js frontend
│  ├─ api/                 # Express API (all business logic + AI pipelines)
│  └─ agent/               # LiveKit AI Teacher agent (SELF-CONTAINED, see 9.6)
├─ packages/
│  └─ shared/              # zod schemas + TS types shared by web and api (NOT used by agent)
├─ n8n/
│  └─ workflows/           # exported n8n workflow JSON files
├─ scripts/                # setup-indexes.ts, seed.ts, etc.
├─ docs/                   # PROGRESS.md, DECISIONS.md, ARCHITECTURE.md, DEMO.md
├─ docker-compose.yml      # mongodb-atlas-local + n8n
├─ .env.example
└─ README.md
```

---

## 3. Accounts and environment variables

### 3.1 Accounts the human must create (README must list these with links)

| Service | Plan | Used for |
|---|---|---|
| LiveKit Cloud | Free "Build" plan (1,000 agent minutes/month, 5 concurrent sessions, 1 agent deployment, small inference credit) | Live lessons + agent hosting |
| LiveKit CLI `lk` | Install, then `lk cloud auth` | Running/deploying the agent |
| LemonSlice | API key | Avatar video from the teacher's photo |
| Cartesia | **Pro ($5/mo)**: the free plan has no voice cloning | Teacher voice clone + TTS |
| Google AI Studio (Gemini) **or** OpenAI | API key | LLM + embeddings |
| Cloudinary | Free | File storage |
| MongoDB Atlas | Free M0 (prod) / Docker locally | Database + vector search |
| Google Cloud | YouTube Data API v3 key | Playlist discovery |
| Resend (optional) | Free | Emails (dev: log to console) |
| Google OAuth client (optional) | Free | "Sign in with Google" |

### 3.2 `.env.example` (root; each app reads what it needs)

```bash
# ---- general
NODE_ENV=development
WEB_URL=http://localhost:3000
API_URL=http://localhost:4000
INTERNAL_API_KEY=change-me-long-random      # shared secret for n8n + agent -> API internal routes
JWT_SECRET=change-me-long-random
ALLOWED_EMAIL_DOMAINS=                       # e.g. "students.example.edu.pk,example.edu.pk"; empty = allow any

# ---- database
MONGODB_URI=mongodb://localhost:27017/ustaad?directConnection=true

# ---- AI (app)
LLM_PROVIDER=google                          # google | openai
GOOGLE_GENERATIVE_AI_API_KEY=
OPENAI_API_KEY=
LLM_MODEL=                                   # e.g. current Gemini Flash model id; check provider docs at build time
LLM_VISION_MODEL=                            # model used for OCR of photographed papers (can equal LLM_MODEL)
EMBEDDING_PROVIDER=openai                    # openai | google
EMBEDDING_MODEL=text-embedding-3-small       # or gemini-embedding-001
EMBEDDING_DIMENSIONS=1536                    # must match the vector index; 768 if using gemini with outputDimensionality=768

# ---- files
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=

# ---- LiveKit / AI Teacher
LIVEKIT_URL=wss://<project>.livekit.cloud
LIVEKIT_API_KEY=
LIVEKIT_API_SECRET=
LIVEKIT_AGENT_NAME=ustaad-teacher
LEMONSLICE_API_KEY=
CARTESIA_API_KEY=
CARTESIA_DEFAULT_VOICE_ID=                   # fallback stock voice if a teacher has no clone
LESSON_MAX_MINUTES=10
LESSON_DAILY_MINUTES_PER_STUDENT=20

# ---- automation
N8N_BASE_URL=http://localhost:5678           # empty = use in-process node-cron fallback
N8N_WEBHOOK_INGEST=/webhook/ustaad-ingest
N8N_WEBHOOK_PLAN=/webhook/ustaad-plan

# ---- other
YOUTUBE_API_KEY=
RESEND_API_KEY=
EMAIL_FROM=Ustaad <noreply@example.com>
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# ---- seed
SEED_UNIVERSITY_NAME=Demo University
SEED_UNIVERSITY_EMAIL_DOMAIN=example.edu.pk
```

`apps/agent/.env.local` (separate, because the agent is deployed on its own): `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVEKIT_AGENT_NAME`, `USTAAD_API_URL`, `INTERNAL_API_KEY`, `LEMONSLICE_API_KEY`, `CARTESIA_API_KEY`, `CARTESIA_DEFAULT_VOICE_ID`, `LLM_PROVIDER`, `GOOGLE_API_KEY` / `OPENAI_API_KEY`, `AGENT_LLM_MODEL`, `AGENT_STT_MODEL`, `LESSON_MAX_MINUTES`.

---

## 4. Data model (Mongoose)

All documents have `createdAt/updatedAt`. Use ObjectId refs. Index every field used in filters.

```ts
University   { name, slug, emailDomains: string[], city, logoUrl?, active }
Department   { universityId, name, slug }
Degree       { universityId, departmentId, name /* "BS Software Engineering" */, code /* "BSE" */, totalSemesters }
Course       { universityId, departmentId, code /* "CSC336" */, title, creditHours, description, topics: string[] /* syllabus outline */ }
Teacher      { universityId, departmentId, name, title /* "Sir", "Dr." */, email?, photoUrl?, bio?, userId? /* if teacher has an account */ }
Offering     { universityId, courseId, teacherId, degreeId, semesterLabel /* "Fall 2026" */, section /* "FA24-BSE-C" */,
               midtermDate?, finalDate?, quizDates?: Date[] }   // one course taught by one teacher to one section in one term

User         { name, email (unique), passwordHash?, googleId?, emailVerified, role: 'student'|'teacher'|'moderator'|'admin',
               universityId?, departmentId?, degreeId?, semester?, section?, regNo?,
               reputation: number, moderatorOfOfferingIds: ObjectId[],
               profile: { goals: [{offeringId, goal: 'pass'|'good_grade'|'mastery'}], interests: string[],
                          weeklyHours: number, preferredDays: string[], learningStyle: 'video'|'reading'|'practice'|'mixed',
                          language: 'en'|'roman_ur' } }
Enrollment   { userId, offeringId, active }

Material     { universityId, courseId, teacherId, offeringId?, uploadedBy,
               kind: 'past_paper'|'notes'|'quiz'|'assignment'|'slides',
               examType?: 'midterm'|'final'|'quiz'|'assignment'|'sessional', year?, term?,
               title, fileUrl, filePublicId, mimeType, pages?,
               status: 'uploaded'|'processing'|'pending_review'|'approved'|'rejected'|'failed',
               aiSummary?, topics: string[], duplicateOf?, rejectReason?, extractedTextPreview? }
Chunk        { materialId, universityId, courseId, teacherId, kind: 'question'|'note',
               examType?, year?, status /* copied from material; only 'approved' is searchable */,
               text, questionNumber?, marks?, topics: string[], embedding: number[] /* EMBEDDING_DIMENSIONS */,
               sourceLabel /* "Midterm 2024 · Q3" or "Notes · Lecture 5" */ }

Resource     { courseId, topics: string[], type: 'youtube_playlist'|'youtube_video'|'article'|'book',
               url, title, channel?, itemCount?, durationMinutes?, thumbnailUrl?, addedBy?: userId, source: 'youtube_api'|'user',
               stats: { ratingsCount, ratingAvg, completions, starts, quizUplift }, score: number, rankUpdatedAt }
ResourceFeedback { resourceId, userId, rating 1-5, completed: boolean, helpedWithTopic?: string }

StudyPlan    { userId, weekStart: Date, generatedBy: 'ai', reason: 'onboarding'|'profile_change'|'rebalance'|'manual',
               sessions: [{ _id, offeringId, topic, day: Date, startTime?, minutes, resourceIds: ObjectId[], materialIds: ObjectId[],
                            status: 'planned'|'done'|'missed'|'skipped' }] }
QuizAttempt  { userId, offeringId, topic?, source: 'tutor'|'lesson'|'practice', questions: [{q, options?, answer, userAnswer, correct}],
               score: number /* 0-100 */ }
ChatThread   { userId, offeringId, mode: 'explain'|'solve'|'quiz'|'exam_prep', title }
ChatMessage  { threadId, role: 'user'|'assistant', content, citations: [{chunkId, sourceLabel, materialId}] }

TeacherAvatar { teacherId (unique), status: 'none'|'processing'|'ready'|'withdrawn'|'failed',
                photoUrl, photoPublicId, voiceSampleUrl, voiceSamplePublicId, cartesiaVoiceId?,
                consent: { given: boolean, givenByUserId, onBehalf: boolean /* admin uploaded with teacher's permission */,
                           statementVersion: string, statementText: string, at: Date, ip?: string },
                withdrawnAt? }
Lesson       { userId, teacherId, offeringId, topic, roomName (unique), status: 'starting'|'live'|'ended'|'failed',
               mode: 'avatar'|'voice_only', startedAt?, endedAt?, minutes?, board: [{title, points: string[], at}],
               transcript: [{role: 'teacher'|'student', text, at}], summary?, quiz?: QuizAttempt ref }

Notification { userId, type, title, body, link?, read }
WorkflowRun  { workflow: 'ingest'|'plan'|'rank'|'weekly_report', trigger: 'n8n'|'cron'|'manual', status: 'running'|'ok'|'error',
               input?, output?, error?, startedAt, finishedAt }
```

### 4.1 Search indexes (created by `scripts/setup-indexes.ts`, idempotent)

Vector index on `chunks` (name `chunk_vector`, type `vectorSearch`):

```json
{ "fields": [
  { "type": "vector", "path": "embedding", "numDimensions": 1536, "similarity": "cosine" },
  { "type": "filter", "path": "universityId" },
  { "type": "filter", "path": "courseId" },
  { "type": "filter", "path": "teacherId" },
  { "type": "filter", "path": "status" },
  { "type": "filter", "path": "kind" },
  { "type": "filter", "path": "examType" },
  { "type": "filter", "path": "year" }
] }
```

`numDimensions` comes from `EMBEDDING_DIMENSIONS`. Also create an Atlas Search (full-text) index `chunk_text` on `text` and `topics` for keyword search. If `$search` is unavailable, fall back to a normal MongoDB `$text` index; write the choice to DECISIONS.md. The script waits until indexes report ready.

---

## 5. Backend API (Express, `apps/api`)

Structure: `src/{config,db,models,routes,services,ai,workflows,middleware,lib}`. Middleware: `helmet`, CORS (only `WEB_URL`, credentials), `express-rate-limit` (strict on auth and AI routes), JSON body limit, a central error handler that returns `{error: {code, message}}`, request logging (`pino`).

**Auth roles:** `requireAuth`, `requireRole('admin'|'moderator'|'teacher')`, `requireInternalKey` (header `x-internal-key` = `INTERNAL_API_KEY`) for routes n8n and the agent call.

### Public/user routes (prefix `/api`)

```
POST   /auth/signup                 {name,email,password} -> sends 6-digit verification code (Resend or console)
POST   /auth/verify                 {email,code}
POST   /auth/login | /auth/logout | GET /auth/me
GET    /auth/google  , GET /auth/google/callback     (only if GOOGLE_CLIENT_ID set)

GET    /universities                , GET /universities/:id/departments
GET    /departments/:id/degrees     , GET /degrees/:id/courses?semester=
GET    /courses/:id/offerings       (teacher + section options)
POST   /me/onboarding               {universityId, departmentId, degreeId, semester, section, regNo, enrollments:[offeringId], profile}
PATCH  /me/profile                  -> triggers plan workflow (reason 'profile_change')

GET    /offerings/:id               (course, teacher, dates, counts)
GET    /offerings/:id/materials?kind=&examType=&year=
POST   /materials                   multipart {file, offeringId|courseId+teacherId, kind, examType?, year?, title} -> triggers ingest workflow
GET    /materials/:id               , GET /materials/:id/file (signed URL)
GET    /teachers/:id                (profile, offerings, paper pattern stats, avatar status)

GET    /search?q=&courseId=&teacherId=&kind=&examType=&year=&limit=   -> hybrid results (Section 6)
GET    /search/similar/:chunkId     -> similar questions + "appeared N times" count
GET    /offerings/:id/topic-frequency   -> [{topic, count, years:[...]}] from that teacher's past papers

POST   /tutor/threads               {offeringId, mode}
GET    /tutor/threads?offeringId=   , GET /tutor/threads/:id/messages
POST   /tutor/threads/:id/chat      streaming endpoint (AI SDK UI message stream)

GET    /offerings/:id/resources     ranked list
POST   /resources                   {courseId, url, title, topics}  (user-suggested)
POST   /resources/:id/feedback      {rating, completed, helpedWithTopic}

GET    /plan/current                , PATCH /plan/sessions/:sessionId {status}
POST   /plan/regenerate             -> plan workflow (reason 'manual')
POST   /quiz/attempts               {offeringId, topic, source, questions}

POST   /lessons                     {offeringId, topic} -> creates Lesson + LiveKit token (Section 9.4)
GET    /lessons/:id                 , GET /lessons?mine=1
POST   /lessons/:id/end             (student pressed End)

GET    /notifications               , POST /notifications/:id/read

# moderator/admin
GET    /moderation/queue            , POST /moderation/materials/:id/approve | /reject {reason}
CRUD   /admin/universities|departments|degrees|courses|teachers|offerings
GET    /admin/workflow-runs
POST   /admin/teachers/:id/avatar   multipart {photo, voiceSample, consentStatement, onBehalf:true}  (Section 9.2)
POST   /teacher/avatar              same as above for a logged-in teacher (onBehalf:false)
DELETE /teacher/avatar | /admin/teachers/:id/avatar   -> withdraw (Section 9.2)
```

### Internal routes (prefix `/internal`, `requireInternalKey`)

```
POST /internal/workflows/ingest/:materialId        runs ingestion pipeline (Section 8.1)
POST /internal/workflows/plan/:userId              {reason} builds/rebalances study plan (8.2)
POST /internal/workflows/replan-sweep              finds students with missed sessions/low quiz scores -> replans (8.2)
POST /internal/workflows/rank-resources            recompute resource scores; discover new playlists (8.3)
POST /internal/workflows/weekly-report             emails + notifications (8.4)
GET  /internal/lessons/:id/context                 everything the agent needs (9.5)
POST /internal/lessons/:id/events                  {type:'started'|'board'|'transcript'|'ended', payload}
POST /internal/search                              {query, courseId, teacherId, limit} -> chunks (agent RAG tool)
```

Each workflow route writes a `WorkflowRun` record (running → ok/error) and is idempotent (safe for n8n retries).

---

## 6. AI Feature 1: Semantic search

**Embedding service** `ai/embeddings.ts`: `embed(texts[]) -> number[][]` using AI SDK `embedMany` with the configured provider/model/dimensions. Batch 64, retry with backoff.

**Hybrid search** `services/search.ts`:
1. Embed the query.
2. `$vectorSearch` on `chunk_vector` with `numCandidates: limit*15`, `limit: limit*3`, filter `{status:'approved', ...userFilters}` (always scope to the user's `universityId`).
3. Keyword search via `$search` (or `$text`) with the same filters.
4. Merge with **Reciprocal Rank Fusion**: `score = Σ 1/(60 + rank_i)`; return the top `limit` with `sourceLabel`, snippet (highlight query terms), material link, year, examType, topics.
5. Parse light intent from the query with a cheap rule-based pass before embedding: a teacher name or "finals/midterm/quiz" or a 4-digit year in the query becomes a filter if it matches a known teacher/examType/year. (Example: "deadlock questions from Sir Ahmed's finals" → `teacherId=Ahmed, examType=final`, semantic query "deadlock".)

**Similar questions**: `$vectorSearch` using a chunk's own embedding, same course, `kind:'question'`; count distinct years where a near-duplicate (cosine ≥ 0.88) appears: "This topic appeared in 4 of the last 5 finals."

**Topic frequency**: aggregate `chunks` where `kind:'question'`, `teacherId`, `courseId` → unwind `topics` → count + list of years. Used by Exam Prep mode, study plans and AI Teacher topic suggestions.

**UI** (`/search` and the search bar on each course hub): results list with source chips, filters (course, teacher, type, exam, year), "Similar questions" drawer, "Ask the tutor about this" button that opens the tutor with that chunk as context.

Unit-test RRF merging and the intent parser.

---

## 7. AI Feature 2: AI tutor chatbot (RAG)

Endpoint `POST /api/tutor/threads/:id/chat` uses AI SDK `streamText` and streams to the client in the AI SDK UI-message format (check the installed `ai` version for the right Express helper, e.g. `pipeUIMessageStreamToResponse`). Frontend uses `useChat` from `@ai-sdk/react`.

**Tools available to the model** (AI SDK tools with zod params):
- `searchMaterial({query, kind?, examType?, year?})` → hybrid search scoped to the thread's course + teacher. Returns chunks with `chunkId` + `sourceLabel`.
- `getTopicFrequency()` → for exam prep.
- `createQuiz({topic, count, style:'mcq'|'short'})` → returns structured questions **in the style of that teacher's past quizzes** (pass 3 sample quiz chunks as style examples). The UI renders it as an interactive quiz; on submit, save a `QuizAttempt`.

**System prompt (per mode)**, built in `ai/prompts/tutor.ts`:
- Base: "You are Ustaad's tutor for {course.code} {course.title}, taught by {teacher.title} {teacher.name} at {university}. Ground every factual answer in the retrieved material and cite sources like [Midterm 2024 · Q3]. If the material doesn't cover it, say so, then answer from general knowledge marked 'General knowledge'. Keep scope to this course. If the student writes in Roman Urdu, reply in simple Roman Urdu mixed with English technical terms."
- `explain`: explain at the student's level with one example, then ask one check question.
- `solve`: step-by-step solution, show the final answer clearly, mention marks if known.
- `quiz`: call `createQuiz`, grade answers, explain mistakes.
- `exam_prep`: call `getTopicFrequency`, list the most likely topics with evidence (years), suggest a revision order.

**Citations**: send citations as message metadata/parts; the UI shows clickable chips that open the material at that question. Save every message with its citations.

**Limits**: 60 tutor messages/student/day (configurable). Return a friendly limit message.

---

## 8. AI Feature 3: Workflow automation (n8n)

**Design:** n8n handles triggers, schedules, retries and the run log. The API does the AI work behind the `/internal/workflows/*` endpoints, so the logic is testable in TypeScript. If `N8N_BASE_URL` is empty, `apps/api/src/workflows/scheduler.ts` uses `node-cron` and direct calls to run the same jobs, so the demo works without n8n. **Both paths must work.**

`docker-compose.yml` runs `n8nio/n8n` (port 5678, persistent volume, `N8N_ENCRYPTION_KEY`, timezone `Asia/Karachi`) and `mongodb/mongodb-atlas-local` (port 27017, persistent volume).

Create these files in `n8n/workflows/` as **valid importable n8n workflow JSON** (nodes such as `n8n-nodes-base.webhook`, `n8n-nodes-base.scheduleTrigger`, `n8n-nodes-base.httpRequest`, `n8n-nodes-base.if`). Use `{{$env.USTAAD_API_URL}}` and `{{$env.INTERNAL_API_KEY}}` (pass them to the n8n container). Verify them by importing with `docker compose exec n8n n8n import:workflow --input=/workflows/<file>.json` (mount the folder). Document the activation steps in the README.

| File | Trigger | Steps |
|---|---|---|
| `ustaad-ingest.json` | Webhook `POST /webhook/ustaad-ingest` `{materialId}` (API calls it after an upload) | HTTP → `/internal/workflows/ingest/:materialId` (timeout 5 min, retry 2×) → IF status=error → HTTP notify admin (`/internal/...` creates a Notification) |
| `ustaad-plan.json` | Webhook `POST /webhook/ustaad-plan` `{userId, reason}` | HTTP → `/internal/workflows/plan/:userId` |
| `ustaad-nightly.json` | Schedule 02:00 daily | HTTP → `/internal/workflows/rank-resources` → HTTP → `/internal/workflows/replan-sweep` |
| `ustaad-weekly-report.json` | Schedule Sunday 18:00 | HTTP → `/internal/workflows/weekly-report` |

### 8.1 Ingestion pipeline (`workflows/ingest.ts`)
1. Set material `processing`. Download the file from Cloudinary.
2. **Extract text**: PDF → `unpdf` (or `pdf-parse`); if a PDF page has little text, treat it as scanned and OCR that page as an image. Images (jpg/png/heic → convert with `sharp`) → **vision LLM OCR** via AI SDK (send the image, ask for faithful transcription with question numbers and marks). DOCX → `mammoth`. PPTX → extract slide text (`pptx-text` style parsing with `jszip`).
3. **Classify** with structured output (zod): `{courseCodeGuess, examType, year, term, isPastPaper, topics[], summary}`. If the guess conflicts with what the uploader selected, keep the uploader's choice and add a flag for the moderator.
4. **Split**: past papers/quizzes → structured output `questions[] {number, text, marks?, topics[]}`; notes/slides → heading-aware chunks of about 700 tokens with 100-token overlap.
5. **Embed** all chunks (batch), build `sourceLabel` ("Final 2025 · Q4", "Notes · Normalization"), insert `Chunk`s with `status:'pending_review'`.
6. **Duplicate check**: for each question chunk, vector search the same course; cosine ≥ 0.97 against an approved chunk → mark material `duplicateOf` if more than 70% of its questions match.
7. Set material `pending_review` (or auto-approve if the uploader is a moderator/teacher/admin) and notify the moderators of that offering.
8. On moderator approval: material + chunks → `approved`; uploader `reputation += 10`.
Errors: material `failed` with message; the WorkflowRun stores the error.

### 8.2 Study plan (`workflows/plan.ts`)
Inputs: student profile (goal per course, weeklyHours, preferredDays, learningStyle), enrollments, offering exam dates, topic frequency per offering, top resources per topic, last 4 weeks of session statuses and quiz scores.
1. **Deterministic allocation first** (unit-tested): split weekly minutes across courses by weight = goal factor (pass 1.0, good_grade 1.3, mastery 1.6) × exam proximity factor (×1.5 if an exam is within 14 days, ×2 within 7) × weakness factor (avg quiz score < 50 → ×1.3). Sessions of 30–90 min on preferred days.
2. **LLM fills in content** (structured output): for each allocated slot, choose a topic (prioritize high-frequency topics not yet covered, then weak topics) and attach 1–2 resources/materials matching the learning style. Short reason per session.
3. Save the `StudyPlan` for the current week; notify the student.
**Replan sweep**: students with ≥2 missed sessions this week, or a quiz score < 50 in the last 3 days → plan with reason `rebalance` (move missed topics forward, add a revision slot).

### 8.3 Resource ranking + discovery (`workflows/rankResources.ts`)
- **Discovery** (if `YOUTUBE_API_KEY`): for each course topic with fewer than 3 resources, YouTube search `type=playlist`, `q="{course title} {topic}"`, top 5 → store as `Resource` (`source:'youtube_api'`). Respect quota: max 50 searches per run.
- **Score** (unit-test this formula):
  `bayes = (C*m + ratingsCount*ratingAvg) / (C + ratingsCount)` with `C=5`, `m=3.5`;
  `completionRate = completions / max(starts, 1)`;
  `quizUplift` = avg quiz score on that topic for students who completed the resource minus those who didn't (clamped −20…+20, 0 if fewer than 3 students per side);
  `score = 0.5*(bayes/5) + 0.3*completionRate + 0.2*((quizUplift+20)/40)`.
- Save `score`, `rankUpdatedAt`. The UI shows the reason text: "4.6★ from 23 students · 71% finished · +8 quiz points".

### 8.4 Weekly report (`workflows/weeklyReport.ts`)
Per active student: hours studied vs planned, sessions done/missed, quiz average per course, upcoming exams/quizzes in the next 7 days, next week's top 3 tasks. A 3-sentence encouraging summary from the LLM. Send an email (Resend; console in dev) + create a Notification.

---

## 9. AI Feature 4: AI Teacher live lessons (LiveKit) ★ professor's priority

### 9.1 What the student experiences
On a course hub, the **"Live Lesson"** tab shows the teacher's avatar card and status, a topic box with suggestions (top topics from topic frequency + syllabus topics), the level (from the student's semester) and length (5/10 min). Press **Start lesson** → `/lesson/[lessonId]` opens. Within a few seconds, a video of the teacher (from his photo) appears and greets the student in his cloned voice, states the plan, and teaches. Key points appear on a **"Board"** panel beside the video as he teaches. A live transcript scrolls below. The student can unmute and interrupt at any time ("Sir, can you repeat that with an example?"). At the end there's a short oral quiz, a summary, and suggested next topics. The lesson record (transcript, board, summary, quiz score) is saved to "My lessons". A permanent badge on the video reads **"AI-generated lesson · not a recording of {teacher name}"**.

### 9.2 Teacher avatar setup (consent-first)
Page `/teacher/avatar` (teacher role) and `/admin/teachers/[id]/avatar` (admin, on the teacher's behalf):
1. **Photo upload** with guidance: one front-facing, well-lit photo, face and mouth clearly visible, plain background, shoulders up. Client-side preview with a portrait crop guide (LemonSlice renders about 368×560 and center-crops). Accept jpg/png/webp ≤ 8 MB. Server: `sharp` → strip EXIF, resize to max 1024 px tall, upload to Cloudinary as a **public** image (LemonSlice needs a public URL), store `photoUrl`.
2. **Voice sample**: record in the browser with `MediaRecorder` (webm/opus) for 20–30 s while reading an on-screen script (provide a 120-word neutral paragraph about studying). Show a level meter, a timer, and play-back and re-record buttons. Or upload an mp3/wav. Server: store the sample on Cloudinary as **authenticated/private**, then **clone with Cartesia**:
   ```
   POST https://api.cartesia.ai/voices/clone
   Headers: Authorization: Bearer $CARTESIA_API_KEY, Cartesia-Version: <current, check docs; was 2026-08-14>
   multipart: clip=<file>, name="ustaad-<teacherId>", language="en", description="Ustaad AI Teacher voice (consented)"
   -> response.id = cartesiaVoiceId
   ```
3. **Consent (required, blocks submit)**: a checkbox with statement text (versioned `v1`): *"I, {teacher name}, confirm that this is my own face and voice, and I allow Ustaad to generate AI teaching lessons that use my likeness and a copy of my voice. Lessons will be labelled as AI-generated. I can withdraw this permission at any time, which deletes my photo, voice sample and voice copy."* For the admin flow the checkbox reads: *"{teacher name} has given me permission to upload their photo and voice for this purpose"*, plus `onBehalf:true`. Save the full consent record.
4. Status `processing` → `ready` (or `failed` with reason). A **"Test voice"** button plays a 5-second Cartesia TTS sample (API endpoint that calls Cartesia TTS bytes and streams audio).
5. **Withdraw**: delete the Cartesia voice (`DELETE /voices/{id}`), delete the Cloudinary assets, set `withdrawn`. Lessons for that teacher then run in `voice_only` mode with a stock voice and no face, or are disabled (admin setting; default: disabled with message).

### 9.3 Architecture

```
Student browser (Next.js /lesson/[id])
   │ 1. POST /api/lessons {offeringId, topic}
   ▼
Express API ── creates Lesson, checks quota, builds LiveKit token with RoomConfiguration → RoomAgentDispatch(agentName, metadata)
   │ 2. returns {serverUrl, participantToken, roomName, lessonId}
   ▼
Browser joins LiveKit room ──► LiveKit Cloud creates room ──► dispatches agent "ustaad-teacher" with metadata
                                                                   │
                         AI Teacher agent (apps/agent, LiveKit Cloud)
                         3. GET /internal/lessons/:id/context  (teacher, photoUrl, voiceId, course, RAG chunks, topic freq)
                         4. AgentSession: STT → LLM (+tools) → Cartesia TTS (cloned voice)
                         5. LemonSlice AvatarSession(agentImageUrl=photoUrl) joins as avatar worker, publishes video+audio
                         6. tools: searchCourseMaterial, writeOnBoard, giveQuiz, endLesson
                         7. POST /internal/lessons/:id/events (started, board, transcript, ended)
```

### 9.4 Starting a lesson (API, `routes/lessons.ts`)
1. Validate that the student is enrolled in the offering; check `LESSON_DAILY_MINUTES_PER_STUDENT` against today's lessons; check that the teacher's avatar is `ready` (else `voice_only` if allowed, else 409 with a message).
2. Create `Lesson {status:'starting', roomName:`lesson_${id}`}`.
3. Build the token with `livekit-server-sdk`:
   ```ts
   import { AccessToken } from 'livekit-server-sdk';
   import { RoomConfiguration, RoomAgentDispatch } from '@livekit/protocol';
   const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, { identity: `student_${userId}`, name: user.name, ttl: '30m' });
   at.addGrant({ roomJoin: true, room: roomName, canPublish: true, canSubscribe: true, canPublishData: true });
   at.roomConfig = new RoomConfiguration({
     agents: [ new RoomAgentDispatch({ agentName: LIVEKIT_AGENT_NAME,
       metadata: JSON.stringify({ lessonId, topic, studentName: user.name, semester: user.semester, mode }) }) ],
   });
   const participantToken = await at.toJwt();
   ```
   Token dispatch only happens when the room is first created, so the room name must be unique per lesson. If the student reconnects after the room was created and the agent isn't present, dispatch again with `LiveKitAPI().agentDispatch.createDispatch(roomName, agentName, {metadata})`.
4. Return `{serverUrl: LIVEKIT_URL, participantToken, roomName, lessonId}`.
5. A safety job marks lessons `starting` for more than 2 minutes as `failed`, and lessons `live` for longer than `LESSON_MAX_MINUTES + 2` as `ended`.

### 9.5 Agent context (API `GET /internal/lessons/:id/context`)
Returns: `teacher {name, title}`, `avatar {photoUrl, cartesiaVoiceId, status}`, `course {code, title, topics}`, `university`, `topic`, `student {name, semester, language}`, `ragChunks`: top 8 hybrid-search chunks for the topic from that teacher's approved material (notes first, then past-paper questions), `topicFrequency` (top 10), `maxMinutes`. Keep it under 30 KB.

### 9.6 The agent (`apps/agent`): SELF-CONTAINED package
`apps/agent` must build and deploy **on its own** with `lk agent create` from its folder: no imports from `packages/shared`, its own `package.json`, `tsconfig.json`, `.env.example`, and `Dockerfile` (let `lk agent create` generate it if supported; otherwise write one for Node 24). Exclude it from Vercel/Render builds.

Dependencies (check the latest 1.x versions): `@livekit/agents`, `@livekit/agents-plugin-lemonslice`, `@livekit/agents-plugin-cartesia`, `@livekit/agents-plugin-google` and/or `@livekit/agents-plugin-openai`, `@livekit/agents-plugin-silero` (VAD) if needed, a noise-cancellation plugin if available, `zod`, `dotenv`.

**Reference shape (verify against installed types):**
```ts
import { type JobContext, defineAgent, cli, ServerOptions, voice, inference, llm } from '@livekit/agents';
import * as cartesia from '@livekit/agents-plugin-cartesia';
import * as lemonslice from '@livekit/agents-plugin-lemonslice';
import { fileURLToPath } from 'node:url';

export default defineAgent({
  entry: async (ctx: JobContext) => {
    const meta = JSON.parse(ctx.job.metadata || '{}');          // {lessonId, topic, ...}
    const lc = await fetchLessonContext(meta.lessonId);           // GET /internal/lessons/:id/context with x-internal-key

    const session = new voice.AgentSession({
      stt: new inference.STT({ model: process.env.AGENT_STT_MODEL! }),   // LiveKit Inference STT (no extra key)
      llm: makeLLM(),                                                      // google/openai plugin with own key (saves inference credit)
      tts: new cartesia.TTS({ model: 'sonic-3', voice: lc.avatar.cartesiaVoiceId ?? process.env.CARTESIA_DEFAULT_VOICE_ID! }),
      turnHandling: { turnDetection: new inference.TurnDetector() },     // if available in installed version
    });

    const teacher = new voice.Agent({ instructions: buildTeacherPrompt(lc), tools: buildTools(ctx, lc) });

    if (lc.mode === 'avatar') {
      const avatar = new lemonslice.AvatarSession({
        agentImageUrl: lc.avatar.photoUrl,
        agentPrompt: 'A calm, friendly university professor teaching; natural small head movements and hand gestures.',
        agentIdlePrompt: 'Listening attentively, slight nods.',
      });
      await avatar.start(session, ctx.room);   // avatar worker publishes synced audio+video; start BEFORE session.start
      // if the installed API has wait-for-join, await it so video is live before the greeting
    }

    await session.start({ agent: teacher, room: ctx.room /*, disable direct audio output when an avatar is used, per docs */ });
    await ctx.connect();
    await postEvent(meta.lessonId, 'started', {});
    session.generateReply({ instructions: 'Greet the student by name, say the topic and a 3-part plan in under 20 seconds, then begin part 1.' });

    // lesson timer: at maxMinutes-1, ask the LLM to wrap up; at maxMinutes, end
    // ctx.addShutdownCallback(async () => postEvent(meta.lessonId, 'ended', { transcript: session.history ... }))
  },
});

cli.runApp(new ServerOptions({ agent: fileURLToPath(import.meta.url), agentName: process.env.LIVEKIT_AGENT_NAME ?? 'ustaad-teacher' }));
```

**Fallback chain** (log which one is used): no `LEMONSLICE_API_KEY` or no photo → `voice_only` (frontend shows the teacher's static photo with a speaking animation driven by audio level); no cloned voice → `CARTESIA_DEFAULT_VOICE_ID`; no `CARTESIA_API_KEY` → LiveKit Inference TTS with a stock voice.

**Tools** (define with the agents-js tool API, zod params):
- `searchCourseMaterial({query})` → `POST /internal/search` (scoped to course + teacher). Use it when the student asks something not covered in the preloaded chunks.
- `writeOnBoard({title, points: string[] (max 5, each ≤ 12 words)})` → sends JSON to the room via a **text stream / data message on topic `ustaad.board`** (use whatever the installed SDK offers, e.g. `ctx.room.localParticipant.sendText(json, {topic})`), and posts a `board` event to the API. Call it at the start of every lesson part.
- `giveQuiz({questions: [{q, answer}] (2–3)})` → sends to topic `ustaad.quiz` so the UI shows the questions; the teacher asks them orally; afterwards `recordQuizResult({correct, total})` → API event.
- `endLesson({summary, nextTopics: string[]})` → posts `ended` with summary, says goodbye, then closes the session/room.

**Teacher prompt** `buildTeacherPrompt(lc)` (spoken output; keep it in `src/prompt.ts`, unit-test that it includes topic, teacher name and material):
```
You are an AI teaching avatar of {title} {name}, created with their consent, teaching {course.code} {course.title}
at {university}. You are not the real {name}; if asked, say clearly that you are an AI version made from their
photo and voice to help students revise.

Teach the topic: "{topic}" to {student.name}, a semester {semester} BS student, in about {maxMinutes} minutes.
Base your teaching on this teacher's own material below. Prefer its definitions, notation and examples.
When you use a past-paper question, say which one ("this came in the 2024 final").

LESSON STRUCTURE
1. Greet, name the topic, give a 3-part plan (under 20 seconds).
2. For each part: call writeOnBoard first, explain in short spoken sentences (max ~40 seconds per turn),
   give one concrete example, then ask one quick check question and wait for the answer.
3. One worked past-paper style question if the material has one.
4. Call giveQuiz with 2-3 short oral questions, ask them one at a time, give feedback, then recordQuizResult.
5. Summarize in 3 sentences, suggest 2 next topics, call endLesson.

SPEAKING RULES
- This is speech: no markdown, no bullet symbols, no code blocks, no URLs. Say formulas and code in words.
- Short sentences. Pause for questions. If interrupted, answer the question, then continue where you left off.
- If the student speaks Urdu or Roman Urdu, you may mix simple Urdu phrases with English technical terms.
- Stay on {course.title}. Politely redirect off-topic requests.
- If the material doesn't cover something, say "this isn't in Sir's notes, but generally..." and keep it brief.

TEACHER MATERIAL
{ragChunks with sourceLabels}
MOST TESTED TOPICS FOR THIS TEACHER
{topicFrequency}
```

**Cost guards:** hard stop at `LESSON_MAX_MINUTES`; end after 60 s with no student audio and no agent speech; LemonSlice `idleTimeout`; one active lesson per student.

**Dev & deploy:** `cd apps/agent && pnpm install && lk agent dev` (prints an Agent Console link for testing without the web app). Deploy: `lk agent create` (first time), then `lk agent deploy`. Add secrets with the CLI/dashboard secret mechanism (check `lk agent --help`). The README must explain all of this.

### 9.7 Lesson page (frontend `/lesson/[lessonId]`)
- Use LiveKit's current React stack. **Check `livekit-examples/agent-starter-react`** for the up-to-date pattern (Agents UI components installed via shadcn, `AgentSessionProvider`, a TokenSource, `AgentControlBar`) and copy the approach. Use a **custom token source** that calls our `POST /api/lessons` (don't add a separate Next.js token route; the Express API owns tokens).
- Layout (desktop): left 60% = avatar video tile (agent/avatar video track) with the "AI-generated lesson" badge, connection state and a "Teacher is thinking…" indicator from the agent state; right 40% = tabs **Board** (cards from `ustaad.board` messages, newest on top) | **Transcript** (live) | **Quiz** (from `ustaad.quiz`). Bottom: mic toggle, "End lesson", a timer counting down from max minutes. Mobile: video on top, tabs below.
- On mount: request mic permission with a friendly explanation; if denied, allow a text chat fallback (send typed text to the agent as user input if supported, else show a message).
- On end: call `POST /api/lessons/:id/end`, show the summary card (summary, board points, quiz score, next-topic buttons that start a new lesson), and a link to "My lessons".
- `voice_only` mode: show the teacher photo in a circle with an audio-reactive ring.

---

## 10. Frontend (`apps/web`)

Design: clean and academic; primary dark navy `#14213D`, blue `#1F4E79`, amber accent `#E9A23B`, off-white background `#F6F4EE`; font Inter or DM Sans; shadcn/ui components; responsive; dark mode optional. Use server components for data pages and client components for interactive parts. API client in `lib/api.ts` (fetch with `credentials:'include'`); share zod types from `packages/shared`.

| Route | Contents |
|---|---|
| `/` | Landing: hero, the 4 AI features, how it works, CTA |
| `/signup`, `/login`, `/verify` | Auth forms (email domain hint), Google button if configured |
| `/onboarding` | Stepper: university → department → degree → semester & section & reg no → courses (checkbox) → teacher/section per course → goals per course, interests (chips), weekly hours (slider), preferred days, learning style, language |
| `/dashboard` | Today's study sessions (mark done/skip), my courses grid (teacher, next exam, progress), streak, latest notifications, "Continue lesson" |
| `/courses/[offeringId]` | Header (course, teacher, section, exam countdown) + tabs: **Materials** (filters, list, preview) · **Search** · **Tutor** · **Live Lesson** · **Resources** (ranked, with reason text, rate/complete buttons) · **Exam Prep** (topic frequency chart with Recharts) · **Teacher** |
| `/search` | Global semantic search with filters |
| `/courses/[offeringId]/tutor/[threadId]` | Chat UI: mode selector, streaming messages, citation chips, inline quiz widget |
| `/lesson/[lessonId]` | Section 9.7 |
| `/lessons` | My past lessons (topic, teacher, date, minutes, score) → detail with transcript and board |
| `/plan` | Week view calendar of sessions, mark done/missed, "Regenerate plan", reasons |
| `/upload` | Upload material (drag-drop, course/teacher/type/year) with processing status updates (poll) |
| `/teachers/[id]` | Teacher profile: courses, paper-pattern stats, avatar availability |
| `/teacher/avatar` | Section 9.2 (teacher role) |
| `/moderation` | Queue: extracted preview, AI classification, duplicate warning, approve/reject |
| `/admin` | CRUD for universities, departments, degrees, courses, teachers, offerings; teacher avatar setup; workflow runs table; usage (lesson minutes this month vs the 1,000 free) |

Accessibility: labels on all inputs, keyboard navigation, alt text, captions = the live transcript.

---

## 11. Seed data (`scripts/seed.ts`, idempotent, `pnpm seed`)

- University: `SEED_UNIVERSITY_NAME` with `SEED_UNIVERSITY_EMAIL_DOMAIN`; Department of Computer Science; Degree BS Software Engineering (BSE, 8 semesters).
- Semester 5 courses (Fall 2026, section FA24-BSE-C): Web Technologies, Operating Systems, Database Systems, Software Design and Architecture, Computer Networks, each with a syllabus `topics` list (10–14 topics).
- Teachers: **Sir Rana Ajmal** (Web Technologies) and placeholder teachers for the others (clearly named "Teacher A", "Teacher B"…; the human edits `scripts/seed-data.ts`).
- Users: `admin@demo.local`, `student@demo.local` (Ahmad Ali, reg FA24-BSE-012), `moderator@demo.local`; password `Password123!` printed to console; all marked verified.
- Sample content, **clearly labelled "Sample (synthetic)"**: for Web Technologies, generate 2 sample midterms, 1 sample final, 2 sample quizzes and 3 notes files as text/markdown (HTTP, REST, CSS layout, React hooks, Node/Express, MongoDB, authentication/JWT, WebSockets…), run them through the real ingestion pipeline (with the LLM if keys exist; otherwise insert pre-chunked text and skip embeddings with a warning), and auto-approve.
- 10 resources (real YouTube search if a key is present; otherwise placeholders marked "add link").
- No TeacherAvatar is seeded (needs real consent + real photo/voice).

---

## 12. Build order (phases) with acceptance criteria

Each phase ends with typecheck + lint + tests passing, PROGRESS.md updated, and a commit.

**Phase 0: Scaffold**
- pnpm monorepo, apps/web, apps/api, apps/agent, packages/shared, ESLint + Prettier, Vitest, `.env.example`, docker-compose (atlas-local + n8n), `scripts/setup-indexes.ts`, health endpoint, README skeleton.
- ✅ `docker compose up -d && pnpm dev` starts web on :3000 and api on :4000; `GET /api/health` reports db, vector-index, and per-service "configured" flags.

**Phase 1: Auth, hierarchy, onboarding, materials (no AI yet)**
- Models, auth (email + verify + JWT cookie, optional Google), roles, admin CRUD, onboarding stepper, dashboard shell, course hub with Materials tab, upload to Cloudinary, moderation queue, seed script.
- ✅ A new user can sign up → verify → onboard → see their courses → upload a PDF → a moderator approves it → it appears in Materials.

**Phase 2: Ingestion pipeline + semantic search (the 50% milestone)**
- Section 8.1 (callable directly; n8n wiring comes in Phase 5), embeddings, indexes, hybrid search, similar questions, topic frequency, search UI, Exam Prep chart.
- ✅ Uploading a photographed or PDF past paper produces per-question chunks with topics; searching "deadlock questions" returns relevant questions even when the word isn't present; filters work; similar-questions shows year counts.
- 📌 **This is the minimum for the "50% complete" lab check.** Write `docs/DEMO-50.md` with a 3-minute demo script for this state.

**Phase 3: AI tutor chatbot**
- Section 7: threads, streaming, tools, modes, citations, inline quiz, limits.
- ✅ Asking "explain normalization" in Explain mode streams an answer citing seeded sample material; Quiz Me produces an interactive quiz that saves a QuizAttempt.

**Phase 4: AI Teacher live lessons (LiveKit)**
- Section 9 fully: avatar setup + consent + Cartesia clone + withdraw; lesson start API + token dispatch; agent with tools, prompt, board/quiz data messages, timers, fallbacks; lesson page; My lessons.
- ✅ With all keys set: start a lesson on "REST APIs" for Web Technologies → the avatar from the uploaded photo appears and speaks in the cloned voice → board cards appear → the student interrupts by voice and gets an answer → the lesson ends with a summary saved in My lessons. Without a LemonSlice key, the same flow works in voice_only mode.
- Also verify the agent alone with `lk agent dev` + Agent Console.

**Phase 5: Workflow automation, study plans, resources, reports**
- n8n workflow JSON files + import verification, node-cron fallback, plan generation + replan sweep, resource discovery + ranking, weekly report, notifications, `/plan` page, Resources tab, WorkflowRun admin table.
- ✅ Uploading a file triggers the n8n ingest workflow (visible in n8n executions and in WorkflowRuns); "Regenerate plan" builds a week plan respecting weekly hours; running the nightly workflow updates resource scores; the weekly report appears as a notification (and email or console log).

**Phase 6: Polish, tests, deploy**
- Empty/loading/error states everywhere, rate limits, Playwright smoke test (signup → onboarding → search → tutor answer), seed + demo script `docs/DEMO.md` (5-minute class demo), `docs/ARCHITECTURE.md` with a Mermaid diagram, deploy guides (Vercel web, Render api, Atlas, LiveKit Cloud agent, n8n), production CORS/cookie settings (`SameSite=None; Secure` across domains).
- ✅ Fresh clone → README steps → working app locally; deploy instructions verified as far as possible without real credentials.

---

## 13. Testing checklist

- **Unit (Vitest):** RRF merge, query intent parser, chunker, ranking formula, plan allocation, teacher prompt builder, metadata parsing in the agent, consent validation.
- **API (Supertest)** against the docker atlas-local DB (`MONGODB_URI_TEST`): auth flow, role guards, internal-key guard, upload validation (type/size), lesson creation (quota, enrollment, avatar status, token contains the dispatch config: decode the JWT in the test), withdraw avatar.
- **AI calls are mocked in tests** (inject a fake AI provider); never call paid APIs in CI.
- **Playwright smoke** as in Phase 6.
- **Manual checklist** in `docs/MANUAL-TESTS.md` for the live lesson (camera/mic permissions, interrupt, end, reconnect, voice_only fallback, withdraw consent blocks new lessons).

---

## 14. Reference docs (check these before coding the matching part)

- LiveKit Agents voice AI quickstart (Node): https://docs.livekit.io/agents/start/voice-ai-quickstart/
- Agent dispatch (explicit, token, metadata): https://docs.livekit.io/agents/server/agent-dispatch/
- Job context / metadata / shutdown callbacks: https://docs.livekit.io/agents/server/job/
- Virtual avatars overview: https://docs.livekit.io/agents/models/avatar/
- LemonSlice plugin (avatar from one image; Node + Python): https://docs.livekit.io/agents/models/avatar/plugins/lemonslice/
- Cartesia TTS in LiveKit (plugin with own key supports custom voices): https://docs.livekit.io/agents/models/tts/cartesia/
- Cartesia voice clone API: https://docs.cartesia.ai/api-reference/voices/clone
- LiveKit React starter (Next.js, Agents UI, avatar support): https://github.com/livekit-examples/agent-starter-react
- LiveKit frontends overview: https://docs.livekit.io/frontends/
- MongoDB Vector Search (local Docker via `mongodb/mongodb-atlas-local`): https://www.mongodb.com/docs/search/self-managed/current/installation/quick-start/
- Vercel AI SDK: https://ai-sdk.dev/docs
- n8n workflow import CLI: https://docs.n8n.io/hosting/cli-commands/

---

## 15. Definition of done

- All four AI features work end to end with keys present, and degrade gracefully without them.
- Consent is required for every teacher avatar, withdrawal works, and every lesson is labelled AI-generated.
- `README.md` lets a classmate run the project from a fresh clone in under 15 minutes (plus account setup).
- `docs/DEMO.md` gives a 5-minute demo: login as student → course hub → semantic search → tutor with citations → **live AI lesson with the teacher's avatar** → study plan → n8n executions screen.
- PROGRESS.md fully ticked; DECISIONS.md explains every deviation from this plan.
