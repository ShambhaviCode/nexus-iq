# syntax=docker/dockerfile:1.7
# Build context: repository root.
FROM node:22.20-bookworm-slim AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /repo

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc turbo.json ./
COPY packages ./packages
COPY apps/api ./apps/api
COPY apps/analytics/fixtures/demo/demo-dataset.json ./fixtures/demo-dataset.json
RUN pnpm install --frozen-lockfile --filter @nexus/api... --filter @nexus/database
RUN pnpm --filter @nexus/database generate
RUN pnpm --filter @nexus/api... build
RUN pnpm deploy --legacy --filter @nexus/api --prod /out

# One-off release task: `docker run nexus-migrator` with DATABASE_URL set.
FROM build AS migrator
WORKDIR /repo/packages/database
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

FROM node:22.20-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /out ./
# Synthetic demo dataset (every row flagged demo) for the "Load demo data" action.
COPY --from=build --chown=node:node /repo/fixtures/demo-dataset.json ./fixtures/demo-dataset.json
ENV DEMO_DATASET_PATH=/app/fixtures/demo-dataset.json
USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Same image runs the standalone ingestion worker with: node dist/src/worker.js  (set WORKER_ENABLED=false on API tasks)
CMD ["node", "dist/src/main.js"]
