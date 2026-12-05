# Nexus IQ

Esports intelligence platform (League of Legends). Monorepo: NestJS API, Next.js web (Phase 3), FastAPI analytics (Phase 3).

**Status: Phase 2a — backend foundation.** See `docs/engineering/IMPLEMENTATION_PLAN.md` for what is implemented and verified.

## Quickstart (local)

Requirements: Node ≥ 22.18, pnpm 10, PostgreSQL 16, Redis 7 (or Docker).

```bash
pnpm install
pnpm dev:services                 # native Postgres+Redis (or: docker compose -f infrastructure/docker/docker-compose.yml up -d postgres redis)
cp apps/api/.env.example apps/api/.env && cp apps/api/.env.example packages/database/.env   # then set JWT_ACCESS_SECRET
pnpm --filter @nexus/database generate
pnpm db:migrate                   # prisma migrate deploy
pnpm build
node --env-file=apps/api/.env apps/api/dist/src/main.js
# → http://localhost:4000/docs  (Swagger)   http://localhost:4000/health/ready
```

## Quality gates
```bash
pnpm typecheck && pnpm lint && pnpm test
TEST_PERSISTENCE=prisma pnpm --filter @nexus/api test   # against a migrated TEST_DATABASE_URL
bash infrastructure/scripts/smoke-test.sh               # boots dist/ and runs the auth/tenancy flow over HTTP
```

## Docs
- Product: `docs/product/PRODUCT_SPEC.md`, `docs/product/DESIGN.md`
- Architecture: `docs/architecture/ARCHITECTURE.md`, `docs/architecture/DATABASE_SCHEMA.md`
- Engineering: `docs/engineering/IMPLEMENTATION_PLAN.md`, `docs/engineering/ENVIRONMENT.md`
