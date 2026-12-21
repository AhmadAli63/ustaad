# Ustaad AI Teacher agent (LiveKit Agents, Node 24). Built by `lk agent create` / `lk agent deploy` from this folder.
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY patches ./patches
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
# pre-download model files (turn detector / VAD) so cold starts are fast
RUN node dist/agent.js download-files || true
USER node
CMD ["node", "dist/agent.js", "start"]
