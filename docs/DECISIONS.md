# Decisions

One line each: decision — reason.

- TypeScript pinned to ~6.0 (not 7.x) — typescript-eslint 8.x supports `<6.1`.
- `apps/agent` is not a pnpm workspace member (own lockfile) — it must install/deploy standalone via `lk agent create`; root scripts call it with `pnpm --dir apps/agent`.
- Node 25 was the local runtime at build time; engines require >=24 — LiveKit Agents needs ≥24.
- Docker MongoDB is published on host port **27018** (configurable via `MONGO_PORT`) — many dev machines already run a local mongod on 27017 without Atlas Search, which silently shadows the container.
- `apps/agent` uses **npm** (own package-lock.json) rather than pnpm — avoids pnpm attaching it to the root workspace; `lk agent create` detects npm natively.
- Local-disk storage fallback (`.uploads/`, dev/test only) when Cloudinary is not configured — keeps upload → ingest → moderation demoable without keys; teacher photos still require Cloudinary (LemonSlice needs a public URL).
- Added `Offering.semester` (degree semester number) — the plan's `GET /degrees/:id/courses?semester=` needs a semester per offering; `Course` stays semester-agnostic.
- Web pages fetch data client-side (with `credentials: 'include'`) instead of in server components — the session cookie belongs to the API's domain (Render), so Next.js servers on Vercel can't see it.
- Native `<select>` styled like shadcn instead of Radix Select — accessible by default, better on mobile, less code.
- Google OAuth implemented with plain `fetch` (authorization-code flow + state cookie) — avoids passport for two routes.
- Verification codes are HMAC-hashed at rest, expire in 15 min, lock after 5 wrong attempts; in non-production without Resend the API returns `devCode` so the verify page can prefill it.
- Moderators with an empty `moderatorOfOfferingIds` moderate their whole university — simplest default for the pilot.
- Seed + ingestion handle synthetic sample material via `Material.inlineText` (no file storage needed).
- `scripts/*.ts` import API source by relative path (no separate package) — third-party deps resolve from `apps/api/node_modules`.
- AI SDK v7: structured output via `generateText({ output: Output.object({ schema }) })` (generateObject still exists but the unified API is the current path). Default models when `LLM_MODEL` is empty: `gemini-flash-latest` / `gpt-5.6`; embeddings `gemini-embedding-001` / `text-embedding-3-small`.
- Scanned PDFs: if any page has <60 chars of text, the whole PDF is sent to the vision model as a file part for transcription (Gemini and OpenAI accept PDFs natively) — avoids a native canvas dependency for page rendering.
- HEIC photos: converted with sharp when the bundled libvips can decode them; otherwise sent raw to the vision model.
- `$vectorSearch` cosine scores are normalised `(1+cos)/2`; thresholds (0.88 similar, 0.97 duplicate) are applied to the de-normalised cosine.
- Without Atlas Search (plain mongod), vector search falls back to in-memory cosine over the filtered chunks (≤3000) and keyword search to `$text` — dev-only safety net; atlas-local and Atlas use the real indexes.
- Embeddings are L2-normalised and include the chunk's topics as a prefix (`topics\ntext`) to sharpen topic queries.
- Seeding without AI keys still produces chunks (rule-based question split + keyword topic matching), no embeddings; `pnpm seed --reingest` redoes them once keys are added.
- Chart bar colour `#2F6FAE` instead of brand `#1F4E79` — the navy failed the dataviz validator's lightness/chroma checks for data marks.
- Text/Markdown materials are previewed by fetching the text (browsers download `text/markdown` in iframes); PDFs/images use an iframe with `frame-ancestors` allowing `WEB_URL`.
- Tutor client sends only the newest message (`prepareSendMessagesRequest`); the server rebuilds history from MongoDB — smaller requests and the DB stays the source of truth.
- Citations: every chunk returned by `searchMaterial` is tracked; the assistant message stores the ones actually cited as `[Label]` in its text (all retrieved if none were cited) and the stream sends them as `finish` message metadata.
- Quiz MCQs are auto-graded client-side; short answers count as correct only on a near-exact match, and the answers are sent back to the tutor to grade and explain.
- `TUTOR_DAILY_MESSAGES` (default 60) counts user messages since local midnight.
- Cartesia via plain REST (`/voices/clone`, `/voices/{id}`, `/tts/bytes`, `Cartesia-Version: 2026-08-14`, `sonic-3`) — no SDK needed for three calls; confirmed against the live docs.
- `livekit-server-sdk` re-exports `RoomConfiguration`/`RoomAgentDispatch`; imported from there instead of `@livekit/protocol` to avoid duplicate-class version mismatches.
- `POST /api/lessons/:id/token` serves both first join and reconnects: it dispatches via the token when the room doesn't exist yet, or calls `createDispatch` when the room exists without an agent (participant kind AGENT=4). The lesson page's `TokenSource.custom` uses the cached credentials from `POST /lessons` once, then this endpoint.
- Agent STT default `deepgram/nova-3` via LiveKit Inference (`AGENT_STT_MODEL`); LLM uses the Google/OpenAI plugin with our own key (saves inference credit), falling back to LiveKit Inference if no key.
- In avatar mode the agent starts LemonSlice before `session.start` and passes `outputOptions.audioEnabled=false` (the avatar worker publishes synced audio+video). If the avatar fails to start, the lesson continues voice-only and tells the client on `ustaad.status`.
- Quiz answers never leave the agent: `ustaad.quiz` carries only question text; results go to the API as a `quiz` event (creates a `QuizAttempt` with source `lesson`).
- Typed fallback when the mic is denied uses `useSessionMessages().send` (LiveKit `lk.chat` topic, which the agent's RoomIO reads as user input).
- Voice-only for teachers without a ready avatar is an admin setting (`Setting lessons.allowVoiceOnlyWithoutAvatar`, default from `LESSON_ALLOW_VOICE_ONLY_WITHOUT_AVATAR`, default off) — the plan's "admin setting; default disabled".
- Teacher accounts are linked to `Teacher` records via `Teacher.userId` (admin sets it); `/teacher/avatar` resolves the logged-in teacher through it.
- Lesson safety sweep runs every minute in the API process (moved into the scheduler in Phase 5).
- n8n 2.x: workflows are activated with `n8n publish:workflow` (`update:workflow --active` is deprecated). Scheduled workflows also get a Manual Trigger ("Run now") because `n8n execute` cannot start from a Schedule trigger; CLI runs need `N8N_RUNNERS_BROKER_PORT` set to a free port while the main n8n is up.
- n8n HTTP nodes use `neverError` + an IF on `$json.status !== 'ok'` → `/internal/notify-admins`, so failures surface as admin notifications and the WorkflowRun keeps the error.
- Workflow idempotency: `runWorkflow` skips a duplicate while a run with the same key (`ingest:<id>`, `plan:<user>`, …) is still running (≤10 min); ingestion itself deletes and rebuilds a material's chunks, so retries are safe.
- Plan regeneration keeps sessions already marked done/skipped this week and only plans the remaining days (budget scaled to the preferred days left); totals are trimmed so they never exceed weekly hours.
- Plan content: deterministic heuristic (missed → frequent-and-uncovered → weak → syllabus) is always computed; the LLM may refine topics/resources/reasons but only ids from the candidate lists are accepted.
- Resource "starts" are recorded when a student opens a resource (`POST /resources/:id/start`); completion rate = completions / starts.
- Resource quiz uplift compares students' average quiz score on the resource's topics (QuizAttempt.topic) for completers vs non-completers, requiring ≥3 students on each side.
- Lesson safety sweep moved into the node-cron scheduler (always on); nightly/weekly cron jobs only run when `N8N_BASE_URL` is empty.
- Playwright smoke mocks only the tutor's model stream (route interception); signup, verification, onboarding, search and thread creation hit the real API/DB. It reuses running dev servers or starts `pnpm dev`.
- Global `generalLimiter` (300 req/min/IP) on `/api`, stricter limits on auth (30/15 min) and AI routes (20/min); disabled in tests.
- Deploy targets documented in docs/DEPLOY.md + `render.yaml`; Vercel builds `packages/shared` before the web app because the web bundle resolves `@ustaad/shared` to `dist/`.
- **Free-first AI Teacher providers (2026-11-23):** checked pricing pages in Chrome. Anam Free ($0: 30 min/month, unlimited custom avatars from a photo, 3-minute sessions, non-commercial) is the default video avatar; Fish Audio API model `s2.1-pro-free` ($0, fair use) is the default voice clone. LemonSlice (no free plan, from $8/mo) and Cartesia (cloning needs Pro, $5/mo) stay as alternatives behind `AVATAR_PROVIDER` / `VOICE_PROVIDER`. Tavus was rejected: its free plan has stock faces only (custom faces need $59/mo). Cheapest upgrade if 3-minute lessons are too short: Anam Starter ($10–12/mo, 5-minute sessions).
- Anam avatars are created server-side at upload (`POST /v1/avatars`, photo square-cropped to 1152×1152 JPEG < 4.5 MB) and hard-deleted (`?hard=true`) on withdrawal; Fish voices via `POST /model` (`train_mode=fast`) and `DELETE /model/{id}`. TeacherAvatar stores `voiceProvider/voiceId` and `avatarProvider/anamAvatarId`; the legacy `cartesiaVoiceId` is still read.
- If either the voice clone or the Anam avatar fails at upload, the avatar is marked `failed` with the provider's reason so the admin can retry with a better photo/sample.
- Fish Audio's free API cannot create clones ("API model creation limit reached (0/0)"), only use them. Added `PUT .../avatar/voice` to attach a voice cloned on fish.audio's free website plan by ID (validated via `GET /model/{id}`); such voices are flagged `voiceExternal` and never deleted by Ustaad.
- ElevenLabs added as a voice provider (`eleven_flash_v2_5` for low latency); `VOICE_PROVIDER=auto` prefers ElevenLabs > Fish Audio > Cartesia. Its API clones voices only on Starter+ plans; `pnpm check:services` reports `can_use_instant_voice_cloning` from `/v1/user/subscription`. Pasting an existing voice ID works for ElevenLabs and Fish.
- **WhatsApp tutor (2026-12-16):** WAHA (WhatsApp gateway, GOWS engine) → Chatwoot (API inbox, shared human inbox) via WAHA's built-in Chatwoot app → Chatwoot agent bot → n8n → `POST /internal/whatsapp/inbound`. Chatwoot Cloud's free Hacker plan lists only live chat (no API inbox), so Chatwoot is self-hosted in the `whatsapp` compose profile. The API never calls WAHA/Chatwoot; n8n holds the bot token and posts replies/handoffs, so the tutor logic stays in the API (tested) and n8n is the glue. Compose setup, bootstrap and `SAFE_FETCH_ALLOW_PRIVATE_NETWORK` reuse a pattern already proven locally.
- Students link a number with a one-time 6-digit code (HMAC-hashed like the email code, 10 min, single use, 5 wrong tries → 30 min lock); one number per account. Bot answers only `pending` conversations; `human`, tutor errors or no LLM key → conversation `open` for staff. Tutor turn prep is shared between the web stream and a non-streamed WhatsApp reply (no quiz widget on WhatsApp: quiz mode writes MCQs inline; last 12 turns sent as history).


## 2026-12-20 · Free voice copy without a saved clone
- Neither free plan can save a voice clone through the API (Fish: "model creation limit (0/0)"; ElevenLabs pay-as-you-go: cloning needs Starter). Fish's free `s2.1-pro-free` TTS does accept `references` (audio + transcript) on each request, so when cloning fails or isn't available Ustaad keeps the consented sample as a **reference clip**: `voiceReference: true`, transcript made by Gemini at setup, no model created.
- The agent gets a 15-minute signed Cloudinary link to the sample in the lesson context and downloads it at lesson start. `@livekit/agents-plugin-fishaudio` 1.10.1 always sent `references: []` and a default `reference_id`. `apps/agent/patches/` (patch-package, run on postinstall and copied in the Dockerfile) forwards `references` and drops the default voice when they are given.
- Admins can switch an existing avatar to it with "Use the recorded sample" (`PUT .../avatar/voice-reference`). Withdrawal clears it with the sample.
- Lessons open with a hidden user-turn cue (`[lesson cue] …`): Gemini rejects a tool call (`writeOnBoard`) that doesn't follow a user turn, which made the teacher silent in some lessons. Cues are left out of the saved transcript.
- Ghost lessons: ending a lesson disconnected first and called `/end` second, and a rejoin in that gap (old token, room recreated) dispatched a second agent that started a new Anam session for ~80 s, so each avatar lesson used about twice the Anam minutes. Now the web app calls `/end` before disconnecting, the lesson context carries `status`, and the agent leaves at once for a lesson that is not `starting`/`live`, before any avatar or voice starts.
