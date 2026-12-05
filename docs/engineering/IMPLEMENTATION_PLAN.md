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

### Status (as of 2026-12-06, end of the build session)

Legend: ✅ implemented and verified by executed tests in the build workspace · 🟡 written, verified only in CI or not executed · ⛔ blocked externally

| Area | Status | Evidence |
|---|---|---|
| Monorepo, shared presets, Turborepo gates | ✅ | `pnpm typecheck/lint/test/build` exit 0 |
| Prisma 7 schema + 2 migrations (identity/tenancy, competitive data), composite tenant FKs, CHECKs | ✅ | applied from empty DB; offline drift check (WASM engine + pg_dump) exit 0, detects injected drift |
| Native `prisma migrate deploy` + `migrate diff --exit-code` | 🟡 | CI only (engine download blocked in sandbox) |
| Auth: Argon2id, JWT, rotating refresh + reuse detection, immediate revocation, race grace window | ✅ | 41 API e2e tests (memory + Prisma) |
| Workspace RBAC + isolation (service, query and DB level) | ✅ | e2e + domain integration tests |
| Rate limiting, CSRF, CSP/Helmet, CORS, request ids, problem+json, audit log | ✅ | e2e |
| Ingestion: JSON/CSV, BullMQ worker, idempotency, dedupe, provenance, quality issues, retry, stuck recovery | ✅ | domain integration tests (real Postgres/Redis/analytics) |
| Python analytics: normalisation, 42 metrics, confidence rules, macro CIs, comparison, demo generator | ✅ | 69 pytest, ruff clean, live service |
| Analytics API with contract validation + Redis caching (data-version invalidation) | ✅ | integration tests |
| Draft engine (Soft/Hard Fearless, sequences, roles, undo, replay-validated serialisation, compare) | ✅ | 52 vitest |
| Draft scenarios API (engine-validated) | ✅ | integration tests |
| AI coach: tool calling, evidence registry, citation + numeric grounding, repair, server confidence, audit | ✅ (scripted LLM) / ⛔ live Claude | pipeline verified with a scripted client; no `ANTHROPIC_API_KEY` in the build environment |
| Scouting reports (+ optional AI summary) | ✅ | integration + e2e |
| Web app (all modules, loading/error/empty states) | ✅ | production build; Playwright journey passes against the running stack |
| OpenTelemetry + Sentry | ✅ boots with both enabled / 🟡 export to a real backend not exercised | |
| Docker images, Compose stack | 🟡 | built in CI; no Docker daemon in sandbox |
| AWS deployment | 🟡 | artefacts + guide only; nothing provisioned |
| GRID | ⛔ | no API key/docs; status-reporting adapter; access route documented |

#### Decisions and deviations
- **TypeScript 6.0.3** (not 7): typescript-eslint and eslint-config-next require `<6.1`.
- **Prisma 7.10.1** stable (npm `latest` is an 8.0 RC). Where the Prisma CLI cannot download its native engine, the client is generated with Prisma's official generator package and migrations are created/checked with Prisma's official WASM schema engine (`packages/database/scripts`). CI uses the native CLI.
- `refresh_tokens.token_hash` is `VARCHAR(64)` + hex CHECK (the WASM engine cannot introspect `CHAR`).
- **Vitest** for NestJS (decorator metadata works under Vitest 5); Jest not needed.
- **Own Redis throttler storage**: the community package does not declare NestJS 12 support.
- **shadcn/ui components hand-written** (registry unreachable); same conventions, on `radix-ui`.
- **Framer Motion** is used via its current package name `motion`.
- Test files relax `no-explicit-any`/`no-unsafe-*` for untyped HTTP JSON assertions; production code keeps every rule.
- Known upstream warning: Prisma 7.10's pg adapter triggers a `pg` 8.23 deprecation notice inside transactions (no functional impact; relevant for pg 9).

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
