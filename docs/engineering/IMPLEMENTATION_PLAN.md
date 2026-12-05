# Nexus IQ — Implementation Plan

## Environment findings (Phase 1 inspection, 2026-12-06)
| Item | Found | Decision |
|---|---|---|
| Repository | None (greenfield) | Create `nexus-iq` monorepo |
| Node | 22.23.5 | Satisfies Prisma 7 (`^22.18`) and Next 16 (`>=20.9`) |
| pnpm | 10.28.0 | Workspace manager |
| Python | 3.13.18, uv available | uv-managed analytics service |
| PostgreSQL | 16.15 | Dev + integration tests run against a native instance; Compose uses `postgres:16` |
| Redis | 7.0.15 | Same approach; Compose uses `redis:7` |
| Docker | CLI present, **no daemon** in the build sandbox | Compose files written and documented; container builds not executed here |
| TypeScript | registry latest 7.0.2 | **Pinned 6.0.3**: `typescript-eslint` and `eslint-config-next` peer range is `<6.1.0`; TS 7 would break linting |
| Prisma | npm `latest` tag points at 8.0.0-rc | **Pinned 7.10.x stable** |
| NestJS | 12.6.x | Current stable |
| Next.js / React | 16.5.0 / 19.3.1 | Current stable |
| Playwright browsers | not installed | Installed during Phase 3 gates if the CDN is reachable |

## Milestones

### Phase 1 — Specs ✅
Product spec, architecture, schema, design, this plan.

### Phase 2a — Running skeleton (status as of 2026-12-06)

Legend: ✅ verified in the build workspace · 🟡 written, verification runs in CI (needs `prisma generate`) · ⛔ blocked

| Item | Status | Evidence |
|---|---|---|
| pnpm + Turborepo monorepo, shared TS/ESLint presets | ✅ | `packages/config` |
| Native Postgres/Redis bootstrap script (idempotent, from wiped data dir) | ✅ | `infrastructure/scripts/dev-services.sh` |
| Prisma 7 schema: identity, tenancy, refresh tokens, audit logs, FKs, indexes | 🟡 | `packages/database/prisma/schema.prisma` |
| Initial migration from **empty** DB | ✅ (psql) / 🟡 (`prisma migrate deploy` + drift check) | 7 tables, 23 indexes, 11 FKs, 5 CHECKs; constraint rejections verified |
| Zod contracts shared by API/web | ✅ | 11 tests |
| Env validation, fail-fast, no secret echo | ✅ | `config.test.ts` |
| Argon2id hashing (OWASP minimums, rehash detection, timing equaliser) | ✅ | `password-hasher.test.ts` |
| Access JWT (HS256, iss/aud/exp/type, alg pinned) | ✅ | e2e: malformed / foreign-signed / alg=none / expired |
| Refresh rotation, hashed storage, absolute expiry, reuse → family revocation, race-safe | ✅ (memory) / 🟡 (Prisma) | e2e suite |
| Workspace isolation at service/query layer (`WorkspaceScope`), 404 for non-members | ✅ (memory) / 🟡 (Prisma) | e2e + direct service-layer test |
| RBAC (role rank, cannot assign/manage ≥ own role, last-owner protection with row lock) | ✅ (memory) / 🟡 (Prisma) | e2e |
| Auth rate limiting (Redis, atomic Lua, multi-replica safe) | ✅ real Redis | e2e 429 test |
| Helmet headers, strict CSP, CORS allow-list, CSRF header guard, request IDs, problem+json | ✅ | e2e |
| Audit log of auth + membership events, secret redaction | ✅ | e2e asserts no password/token appears |
| Swagger/OpenAPI from Zod | 🟡 | served at `/docs`; requires booting `main.ts` |
| Prisma repository adapters | 🟡 | `apps/api/src/infrastructure/prisma` |
| API boot + HTTP smoke flow (DoD) | 🟡 | `infrastructure/scripts/smoke-test.sh`, run in CI |
| Dockerfile / Compose | 🟡 | built in CI `docker` job; no daemon here |
| GitHub Actions | ⛔ needs a repository | `.github/workflows/ci.yml` |

#### Decisions and deviations
- **TypeScript 6.0.3** (not 7): typescript-eslint and eslint-config-next require `<6.1`.
- **Prisma 7.10.1**: npm `latest` tag is an 8.0 RC. Prisma CLI cannot run in the build sandbox (engine download host blocked); per decision, Prisma is retained and verified in CI.
- **Hand-written initial migration** in Prisma's format; CI proves it equals `schema.prisma` with `migrate diff --exit-code`.
- **Repository ports + in-memory test double**: services depend on abstract repositories; the same e2e suites run in-memory locally and against Prisma/Postgres in CI (`TEST_PERSISTENCE=prisma`).
- **Own Redis throttler storage**: `@nest-lab/throttler-storage-redis` does not declare NestJS 12 peer support.
- **Vitest, not Jest**: NestJS 12 DI works under Vitest 5 (decorator metadata emitted); Jest is not needed.
- **Token transport**: browsers receive HttpOnly cookies only; non-browser clients opt into body tokens with `x-nexus-token-transport: body`.
- Known limitation: access tokens remain valid until expiry (≤15 min) after logout; refresh is revoked immediately.
- Known limitation: two tabs refreshing the same token concurrently trigger reuse detection (no grace window).

### Phase 3 — Opponent scouting vertical slice
- [ ] Canonical import formats (JSON, CSV) + demo dataset generator (flagged demo)
- [ ] Python: normalisation, metrics (win rate, objectives, gold diff, duration, player, draft), catalog, pytest
- [ ] API: imports (upload, BullMQ worker, idempotency, dedupe, provenance, quality issues, retry, stuck-job sweeper), providers (file, GRID not-configured)
- [ ] API: teams/players/matches/tournaments read endpoints, scouting endpoint
- [ ] AI: tool registry, evidence builder, Claude client, structured validation, confidence rules, persistence
- [ ] Web: auth, workspace shell, overview, data/imports, scouting list + report, intelligence
- [ ] Tests: vitest (unit+integration), pytest, Playwright happy path

### Phase 4 — Macro analytics + draft
- [ ] `packages/draft-engine` state machine + tests (illegal picks, duplicates, phase transitions, fearless)
- [ ] Draft scenarios API + Draft studio UI + comparison
- [ ] Macro analytics endpoints and views

### Phase 5 — Reports, collaboration, workspace management
### Phase 6 — Hardening, performance, deployment (Amplify, ECS), CI

## Known external blockers
- **GRID**: no documentation or credentials available. Interface + not-configured adapter only.
- **Anthropic API key**: not available in the build environment. Pipeline is tested with a scripted fake client; live calls require `ANTHROPIC_API_KEY`.
