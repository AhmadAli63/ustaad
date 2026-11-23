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
