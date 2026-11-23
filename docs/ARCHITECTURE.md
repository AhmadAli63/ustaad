# Architecture

```mermaid
flowchart LR
  subgraph Browser
    W[Next.js web app<br/>apps/web]
  end
  subgraph API["Express API (apps/api)"]
    R[REST routes /api/*]
    I[Internal routes /internal/*<br/>x-internal-key]
    P[Pipelines: ingest · search · tutor · plan · rank · report]
    S[node-cron scheduler<br/>fallback + lesson sweep]
  end
  DB[(MongoDB Atlas / atlas-local<br/>$vectorSearch + $search)]
  CL[Cloudinary<br/>photos public · docs & voice private]
  AI[Gemini / OpenAI<br/>via Vercel AI SDK]
  N8N[n8n<br/>webhooks + schedules]
  LK[LiveKit Cloud<br/>rooms + agent dispatch]
  AG[AI Teacher agent<br/>apps/agent]
  LS[LemonSlice<br/>avatar video]
  CA[Cartesia<br/>voice clone + TTS]
  YT[YouTube Data API]
  RS[Resend email]

  W -- cookie JWT, fetch / SSE --> R
  W -- WebRTC audio/video + text streams --> LK
  R --> P --> DB
  P --> AI
  R --> CL
  R -- webhook --> N8N -- HTTP --> I --> P
  S --> P
  R -- token with RoomAgentDispatch --> W
  LK -- dispatch metadata --> AG
  AG -- context / events / search --> I
  AG --> CA
  AG --> LS --> LK
  P --> YT
  P --> RS
```

## Request flows

**Upload → ingestion.** `POST /api/materials` stores the file (Cloudinary or local dev disk) and fires the
`ustaad-ingest` webhook. n8n calls `/internal/workflows/ingest/:id` (5 min timeout, retries). The pipeline extracts
text (unpdf / vision OCR / mammoth / pptx), classifies it, splits per question or into ~700-token note chunks,
embeds, inserts `Chunk`s as `pending_review`, checks duplicates, then auto-approves for staff or notifies moderators.

**Search.** Rule-based intent parsing (teacher / exam type / year) → `$vectorSearch` + `$search` (or `$text`) with
the same filters → Reciprocal Rank Fusion (k = 60). Only `approved` chunks of the user's university are searchable.

**Tutor.** `useChat` sends the newest message; the API rebuilds history from MongoDB, streams `streamText` with three
tools (`searchMaterial`, `getTopicFrequency`, `createQuiz`) as an AI SDK UI-message stream, and saves the reply with
the citations it used.

```mermaid
sequenceDiagram
  participant B as Browser (/lesson/[id])
  participant A as Express API
  participant L as LiveKit Cloud
  participant G as Agent (apps/agent)
  participant X as LemonSlice / Cartesia
  B->>A: POST /api/lessons {offeringId, topic}
  A->>A: enrollment, daily minutes, one active lesson, avatar status → mode
  A-->>B: {serverUrl, participantToken (RoomConfiguration → RoomAgentDispatch), lessonId}
  B->>L: join room lesson_<id>
  L->>G: dispatch "ustaad-teacher" with metadata {lessonId, topic, ...}
  G->>A: GET /internal/lessons/:id/context (teacher, avatar, RAG chunks, topic frequency)
  G->>X: AvatarSession(photoUrl) + Cartesia TTS(cloned voice)
  X->>L: avatar publishes synced audio + video
  G->>B: text streams ustaad.board / ustaad.quiz / ustaad.status
  G->>A: POST /internal/lessons/:id/events (started, board, transcript, quiz, ended)
  B->>A: POST /api/lessons/:id/end → summary card
```

**Automation.** n8n owns triggers, schedules and retries; the API owns the logic. With `N8N_BASE_URL` empty,
`node-cron` runs the same jobs. Every run is a `WorkflowRun` document.

## Packages

| Package | Notes |
|---|---|
| `packages/shared` | zod schemas, enums, consent text; built to `dist/` for runtime, source used for types |
| `apps/api` | Express 5, Mongoose 9, AI SDK 7, livekit-server-sdk; tests with Vitest + Supertest on atlas-local |
| `apps/web` | Next.js 16 App Router, Tailwind 4, shadcn-style components, `@ai-sdk/react`, `@livekit/components-react` |
| `apps/agent` | `@livekit/agents` 1.x with LemonSlice, Cartesia, Google/OpenAI plugins; standalone npm package + Dockerfile |

## Security & privacy

- JWT in an httpOnly cookie (`SameSite=None; Secure` in production for the cross-domain web/API pair), bcrypt
  passwords, HMAC-hashed verification codes with expiry and attempt lockout.
- Role guards (`student < teacher < moderator < admin`), university scoping on every data route, internal routes
  behind a shared key, rate limits on auth, AI and general routes, zod validation on every input.
- Teacher avatars require a versioned consent statement; withdrawal deletes the photo, voice sample and Cartesia
  voice. Every lesson carries a visible "AI-generated" badge and the agent states it is an AI version if asked.
