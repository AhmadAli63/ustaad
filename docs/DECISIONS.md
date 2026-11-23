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
