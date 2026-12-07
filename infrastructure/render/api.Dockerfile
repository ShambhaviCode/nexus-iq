# syntax=docker/dockerfile:1.7
# Render free-plan API image. Same build as infrastructure/docker/api.Dockerfile, but it keeps the
# Prisma CLI and applies migrations on start, because free Render services have no pre-deploy or one-off jobs.
# Build context: repository root.
FROM node:22.20-bookworm-slim
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=true
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc turbo.json ./
COPY packages ./packages
COPY apps/api ./apps/api
COPY apps/analytics/fixtures/demo/demo-dataset.json ./fixtures/demo-dataset.json
RUN pnpm install --frozen-lockfile --filter @nexus/api... --filter @nexus/database
RUN pnpm --filter @nexus/database generate
RUN pnpm --filter @nexus/api... build
ENV NODE_ENV=production DEMO_DATASET_PATH=/repo/fixtures/demo-dataset.json
USER node
EXPOSE 4000
CMD ["sh", "-c", "cd /repo/packages/database && pnpm exec prisma migrate deploy && cd /repo/apps/api && exec node dist/src/main.js"]
