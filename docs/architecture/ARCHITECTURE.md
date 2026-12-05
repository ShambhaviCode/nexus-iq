# Nexus IQ — Architecture

## 1. System context

```
 Browser ──HTTPS──▶ apps/web (Next.js 16, Amplify)
                         │  same-origin rewrite /api/* ─────────────┐
                         ▼                                          ▼
                    apps/api (NestJS 12, REST, OpenAPI) ──▶ PostgreSQL 16 (Prisma 7)
                         │   │                         └──▶ Redis 7 (BullMQ queues, throttling)
                         │   └──HTTP (internal)──▶ apps/analytics (FastAPI, deterministic metrics)
                         └──HTTPS──▶ Anthropic Messages API (tool calling)
```

- **web** never talks to Postgres, Redis or analytics. It calls the API through a same-origin rewrite so that auth cookies are first-party.
- **api** is the only component that reads/writes Postgres. It owns auth, tenancy, RBAC, ingestion orchestration, and the AI pipeline.
- **analytics** is a **stateless compute service**. It receives normalised data in the request, returns metric results. It has no DB credentials. This keeps every metric a pure function of its inputs (trivially testable and reproducible) and keeps tenant enforcement in one place.

## 2. Repository layout

```
apps/
  web/          Next.js 16 App Router, Tailwind 4, shadcn/ui, TanStack Query, RHF + Zod
  api/          NestJS 12 modular monolith + BullMQ workers (same image, different entrypoint)
  analytics/    FastAPI service (uv-managed), pandas/Polars/NumPy/SciPy, Pydantic models
packages/
  shared/       Zod contracts (request/response schemas), enums, pure domain helpers
  draft-engine/ Pure TypeScript draft rules engine (no framework deps)
  database/     Prisma schema, migrations, generated client, seed
  api-client/   Typed fetch client built on shared contracts (runtime-validated)
  config/       Shared tsconfig / eslint presets
infrastructure/
  docker/       Dockerfiles, docker-compose.yml
  scripts/      dev / ci helper scripts
docs/
```

Tooling: pnpm workspaces + Turborepo task graph (`build`, `typecheck`, `lint`, `test`). Python service managed by `uv` with a lockfile.

## 3. Key decisions

### 3.1 Contracts: Zod as the single source of truth
Request and response shapes live in `packages/shared` as Zod 4 schemas. They are used:
- by the API for request validation (`ZodValidationPipe`) and for OpenAPI generation (`z.toJSONSchema` → `@ApiBody` / `@ApiOkResponse`),
- by `packages/api-client` to type **and runtime-validate** responses (contract drift fails loudly in dev/test),
- by the web app for React Hook Form resolvers.

Rejected alternative: class-validator DTOs + generated client. That produces two descriptions of each shape (class + generated type) and no runtime response validation in the client.

### 3.2 Analytics boundary
The API gathers tenant-scoped rows with Prisma, maps them to the analytics input schema, and POSTs to `analytics`. Pydantic validates inputs; metric functions are pure. Each response item carries `metric_id`, `metric_version`, `value`, `sample_size`, `coverage`, `source_match_ids`, and `missing_reason` when not computable. Normalisation of imported files (CSV/JSON → canonical) also happens in Python and returns canonical records + data-quality issues; the API persists them.

### 3.3 Ingestion pipeline
```
upload ─▶ ImportBatch(PENDING, sha256) ─▶ BullMQ "ingestion" job
  └─ worker: analytics /v1/normalize ─▶ canonical matches + issues
       └─ per match: single transaction upsert keyed (workspaceId, sourceProvider, sourceExternalId)
            - same contentHash  → SKIPPED_DUPLICATE
            - different hash    → REPLACED (children rebuilt), audit entry
            - new               → CREATED
  └─ ImportBatch(COMPLETED | COMPLETED_WITH_ERRORS | FAILED, counts, issues)
```
- File-level idempotency: identical sha256 in the same workspace returns the existing batch.
- Record-level idempotency: natural key + content hash.
- Failed-job recovery: BullMQ retries with exponential backoff (3 attempts); a startup sweeper re-enqueues batches stuck in `PROCESSING` beyond a lease timeout; `POST /imports/:id/retry` for manual recovery.
- Provider abstraction: `MatchDataProvider` interface (`id`, `describe()`, `status()`, `fetch()`); `FileImportProvider` implemented; `GridProvider` returns `NOT_CONFIGURED` with the missing dependency spelled out. No GRID endpoints are assumed.

### 3.4 AI intelligence pipeline
1. Receive question + optional context (team ID, filters).
2. Claude is given **only** deterministic tools (`resolve_team`, `get_team_scouting`, `get_player_performance`, `get_draft_tendencies`). Tool selection is model-driven, execution is server-side.
3. Each tool call runs tenant-scoped queries and analytics calls; every metric result becomes an evidence item `E1..En`.
4. The model must finish by calling `submit_analysis` whose input schema is the output contract. Validation is Zod-based; a single repair round is allowed, then the request fails with a typed error.
5. Post-validation: every evidence reference in findings must exist; numeric claims must reference evidence; unknown references are rejected.
6. **Confidence is computed by the server** from the cited evidence (see §5) and overrides anything the model says.
7. Source references (match IDs, import batch provenance) are attached from evidence, not from model output.
8. Everything (prompt version, model, tool calls, evidence, raw and validated output, latency, token usage) is persisted in `IntelligenceQuery`.

The LLM client is behind an `LlmClient` interface. Production uses the Anthropic SDK; tests use a scripted fake. If `ANTHROPIC_API_KEY` is absent the endpoint returns `503 AI_PROVIDER_NOT_CONFIGURED`.

Prompts are versioned code artefacts (`prompts/<name>.v<N>.ts`) exporting `id`, `version`, text and a content hash recorded with each query.

### 3.5 Auth and tenancy
- Email + password (argon2id). Access JWT (15 min) + rotating refresh token (30 days, stored hashed, reuse detection revokes the family).
- Tokens set as `HttpOnly; Secure; SameSite=Lax` cookies; `Authorization: Bearer` also accepted for programmatic clients.
- CSRF: cookie-authenticated unsafe methods must send `X-Nexus-CSRF: 1` (cannot be sent cross-site without a CORS preflight, which is not granted).
- Tenancy: routes are `/v1/workspaces/:workspaceId/...`. `WorkspaceGuard` resolves membership and attaches `{workspaceId, role}`; `RolesGuard` enforces `@Roles(...)`. Repositories require a `WorkspaceScope` argument — there is no un-scoped query method for tenant tables.

### 3.6 Cross-cutting API concerns
- Request IDs: `x-request-id` accepted or generated, echoed, bound into the logger (pino via `nestjs-pino`), persisted in audit logs.
- Errors: global exception filter → RFC 9457 `application/problem+json` with `code`, `requestId`; Prisma known errors mapped (P2002→409, P2025→404).
- Rate limiting: `@nestjs/throttler` with Redis storage, stricter limits on auth and AI routes.
- Pagination: cursor-free offset pagination with `page`, `pageSize` (≤100) and `total`; filtering via validated query schemas.

## 4. Deployment

| Component | Target | Notes |
|---|---|---|
| web | AWS Amplify Hosting (SSR) | `API_ORIGIN` env drives the rewrite |
| api + worker | ECS Fargate (or App Runner) from `infrastructure/docker/api.Dockerfile` | Two services, same image, `node dist/main` vs `node dist/worker` |
| analytics | ECS Fargate / App Runner, private | Only reachable from API security group |
| Postgres | RDS PostgreSQL 16 | `prisma migrate deploy` in release step |
| Redis | ElastiCache Redis 7 | |
| CI | GitHub Actions | lint, typecheck, unit, integration (service containers), pytest, build, Playwright |

## 5. Confidence rules (deterministic)

Per evidence item:
- `high`: sample_size ≥ 10 **and** coverage ≥ 0.9
- `medium`: sample_size ≥ 5 **and** coverage ≥ 0.6
- `low`: otherwise, or the metric is flagged `reliability: "experimental"`

Per answer: the minimum over cited evidence items; `low` if no evidence is cited. Coverage = games with all required inputs / games in window. Both numbers are shown next to the answer.
