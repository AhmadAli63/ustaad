# Decisions

One line each: decision — reason.

- TypeScript pinned to ~6.0 (not 7.x) — typescript-eslint 8.x supports `<6.1`.
- `apps/agent` is not a pnpm workspace member (own lockfile) — it must install/deploy standalone via `lk agent create`; root scripts call it with `pnpm --dir apps/agent`.
- Node 25 was the local runtime at build time; engines require >=24 — LiveKit Agents needs ≥24.
- Docker MongoDB is published on host port **27018** (configurable via `MONGO_PORT`) — many dev machines already run a local mongod on 27017 without Atlas Search, which silently shadows the container.
- `apps/agent` uses **npm** (own package-lock.json) rather than pnpm — avoids pnpm attaching it to the root workspace; `lk agent create` detects npm natively.
