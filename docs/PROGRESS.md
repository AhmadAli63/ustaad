# Ustaad build progress

Resume rule: a new session reads this file + `USTAAD_BUILD_PLAN.md` and continues from the first unticked item.

## Phase 0: Scaffold
- [x] pnpm monorepo (apps/web, apps/api, apps/agent [standalone], packages/shared)
- [x] ESLint + Prettier + Vitest
- [x] `.env.example`, `.gitignore`
- [x] docker-compose (atlas-local + n8n)
- [x] `scripts/setup-indexes.ts`
- [x] API health endpoint (db, vector index, per-service configured flags)
- [x] Next.js web app boots on :3000
- [x] Agent package skeleton (builds on its own)
- [x] README skeleton
- [x] Quality gate + commit

## Phase 1: Auth, hierarchy, onboarding, materials
- [x] Mongoose models (all of Section 4)
- [x] Auth: signup + 6-digit verify + login/logout/me, JWT httpOnly cookie, bcrypt
- [x] Optional Google OAuth
- [x] Role guards + internal-key guard
- [x] Hierarchy routes (universities/departments/degrees/courses/offerings)
- [x] Admin CRUD
- [x] Onboarding + profile routes
- [x] Materials upload (Cloudinary, graceful when unconfigured) + list + signed file URL
- [x] Moderation queue approve/reject
- [x] Seed script
- [x] Web: auth pages, onboarding stepper, dashboard shell, course hub + Materials tab, upload page, moderation page, admin page
- [x] API tests (auth flow, role guards, internal key, upload validation)
- [x] Quality gate + commit

## Phase 2: Ingestion + semantic search (50% milestone)
- [x] Embeddings service (AI SDK embedMany, batching, retry)
- [x] Text extraction (PDF/unpdf, OCR via vision LLM, DOCX/mammoth, PPTX/jszip, images/sharp, txt/md)
- [x] Classification + splitting (questions / heading-aware chunks)
- [x] Duplicate check, pending_review/auto-approve, notify moderators
- [x] Vector + text indexes (setup-indexes)
- [x] Hybrid search with RRF + intent parser
- [x] Similar questions + topic frequency
- [x] Search UI + Exam Prep chart
- [x] Unit tests (RRF, intent parser, chunker)
- [x] docs/DEMO-50.md
- [x] Quality gate + commit

## Phase 3: AI tutor
- [x] Threads + messages models/routes
- [x] Streaming chat endpoint with tools (searchMaterial, getTopicFrequency, createQuiz)
- [x] Mode prompts + citations
- [x] Daily limit
- [x] Tutor UI with citation chips + inline quiz + QuizAttempt save
- [x] Quality gate + commit

## Phase 4: AI Teacher live lessons
- [x] Avatar setup API (photo via sharp, voice to Cartesia clone, consent v1, test voice, withdraw)
- [x] Avatar setup UI (teacher + admin), MediaRecorder voice capture
- [x] Lesson start API (quota, enrollment, avatar status, token + RoomAgentDispatch), end, list, safety job
- [x] Internal lesson context + events + search routes
- [x] Agent: session, tools, prompt, data topics, timers, fallbacks
- [x] Lesson page + My lessons
- [x] Tests (lesson creation, token dispatch decode, withdraw, prompt builder, metadata parsing, consent validation)
- [x] docs/MANUAL-TESTS.md
- [x] Quality gate + commit
- [ ] **Unverified:** end-to-end run with real LiveKit/LemonSlice/Cartesia keys (no keys in this environment) — run docs/MANUAL-TESTS.md

## Phase 5: Automation, plans, resources, reports
- [x] n8n workflow JSON (ingest, plan, nightly, weekly-report) + import verification
- [x] node-cron fallback scheduler
- [x] Plan allocation (deterministic, tested) + LLM content + replan sweep
- [x] Resource discovery (YouTube) + ranking formula (tested)
- [x] Weekly report (email/console + notification)
- [x] Notifications routes/UI
- [x] /plan page, Resources tab, WorkflowRun admin table
- [x] Quality gate + commit

## Phase 6: Polish, tests, deploy
- [x] Empty/loading/error states, rate limits
- [x] Playwright smoke test
- [x] docs/DEMO.md, docs/ARCHITECTURE.md (Mermaid)
- [x] Deploy guides + production cookie/CORS
- [x] Final README pass
- [x] Quality gate + commit
- [ ] **Unverified:** real deploys (Vercel/Render/Atlas/LiveKit Cloud) — no credentials in the build environment; steps in docs/DEPLOY.md

## Extra: WhatsApp tutor (WAHA + Chatwoot + n8n)
- [x] Account linking (one-time code), WhatsApp commands, non-streamed tutor reply, internal endpoint + tests
- [x] Dashboard "Tutor on WhatsApp" card
- [x] `whatsapp` compose profile, `pnpm whatsapp:setup`, n8n workflow `ustaad-whatsapp.json`, docs/WHATSAPP.md
- [x] Verified locally: Chatwoot inbox → agent bot → n8n → API → reply in Chatwoot, handoff to `open` (simulated contact)
- [ ] **Unverified:** real WhatsApp phone (needs the QR scan with a spare SIM)

