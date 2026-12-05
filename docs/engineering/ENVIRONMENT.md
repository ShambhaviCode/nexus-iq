# Environment variables

Validated at startup by `apps/api/src/config/env.schema.ts` (Zod). The API exits with code 1 **before listening** and prints every invalid variable by name (never its value). Keep this table in sync with the schema.

## API (`apps/api`)

| Variable | Required | Default | Notes |
|---|---|---|---|
| `NODE_ENV` | no | `development` | `development` \| `test` \| `production` |
| `PORT` | no | `4000` | |
| `TRUST_PROXY_HOPS` | no | `0` | Number of reverse proxies (ALB = 1). Drives `req.ip` for rate limiting and audit logs |
| `DATABASE_URL` | **yes** | — | `postgresql://…`. Also used by Prisma CLI via `packages/database/prisma.config.ts` |
| `REDIS_URL` | **yes** | — | `redis://` or `rediss://`. Rate-limit counters (BullMQ queues from Phase 3) |
| `JWT_ACCESS_SECRET` | **yes** | — | ≥ 32 chars. HS256 signing key for access tokens. Store in AWS Secrets Manager |
| `JWT_ISSUER` | no | `nexus-iq` | |
| `JWT_AUDIENCE` | no | `nexus-iq-api` | |
| `ACCESS_TOKEN_TTL_SECONDS` | no | `900` | 60–3600 |
| `REFRESH_TOKEN_TTL_DAYS` | no | `30` | Absolute session lifetime; rotation does not extend it |
| `COOKIE_SECURE` | no | `true` in production, else `false` | Must not be `false` in production |
| `COOKIE_DOMAIN` | no | unset (host-only) | |
| `COOKIE_PATH_PREFIX` | no | `""` | Path under which browsers reach the API. `/api` behind the web app's rewrite |
| `REFRESH_REUSE_GRACE_SECONDS` | no | `10` | A rotated refresh token replayed within this window returns 409 `REFRESH_RACE` (benign concurrent refresh) instead of revoking the session |
| `ANALYTICS_BASE_URL` | no | `http://127.0.0.1:8000` | Internal URL of the FastAPI analytics service |
| `ANALYTICS_TIMEOUT_MS` | no | `20000` | Per-request timeout (normalisation gets 4×) |
| `ANTHROPIC_API_KEY` | no | unset | Enables the AI coach. Without it the coach reports `AI_PROVIDER_NOT_CONFIGURED`; nothing is faked |
| `ANTHROPIC_MODEL` | no | `claude-sonnet-5-5` | Claude model id |
| `ANTHROPIC_MAX_TOKENS` | no | `4096` | Max output tokens per model turn |
| `DEMO_DATASET_PATH` | no | unset | Path to the synthetic demo dataset; enables "Load demo dataset" (set in the API Docker image) |
| `WORKER_ENABLED` | no | `true` | Run the BullMQ ingestion worker in the API process. Set `false` on API tasks when running `dist/src/worker.js` separately |
| `IMPORT_MAX_BYTES` | no | `15728640` | Upload size limit (15 MiB) |
| `SENTRY_DSN` | no | unset | Enables Sentry error reporting (cookies, headers, bodies, query strings, DB query data and stack variables are **not** collected) |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | no | unset | Enables OpenTelemetry tracing via OTLP/HTTP (`/v1/traces` is appended). `OTEL_SERVICE_NAME` defaults to `nexus-api` |
| `CORS_ORIGINS` | prod: **yes** | none (CORS disabled) | Comma-separated origins allowed to call with credentials |
| `ARGON2_MEMORY_KIB` | no | `19456` | Minimum 19456 (OWASP) |
| `ARGON2_TIME_COST` | no | `2` | Minimum 2 |
| `ARGON2_PARALLELISM` | no | `1` | |
| `RATE_LIMIT_GLOBAL_PER_MINUTE` | no | `300` | Per IP, all routes |
| `RATE_LIMIT_AUTH_PER_MINUTE` | no | `10` | Per IP on register/login/refresh; 5-minute block when exceeded |
| `LOG_LEVEL` | no | `info` | pino level; `silent` in tests |
| `SWAGGER_ENABLED` | no | `true` except production | Serves `/docs` and `/docs/openapi.json` |

## Tests

| Variable | Default | Notes |
|---|---|---|
| `TEST_PERSISTENCE` | `memory` | `prisma` runs the same e2e suites against PostgreSQL via Prisma |
| `TEST_DATABASE_URL` | `postgresql://nexus:nexus_dev_password@127.0.0.1:5432/nexus_test` | Must be migrated; tables are truncated between tests |
| `TEST_REDIS_URL` | `redis://127.0.0.1:6379/15` | DB 15 is flushed between tests |

| `TEST_ANALYTICS_URL` | `http://127.0.0.1:8000` | Analytics service for the integration suite |

## Web (`apps/web`)

| Variable | Default | Notes |
|---|---|---|
| `API_ORIGIN` | `http://127.0.0.1:4000` | Target of the `/api/*` rewrite (server-side only; never exposed to the browser) |
| `NEXT_OUTPUT` | unset | `standalone` for the Docker image; unset for Amplify / `next start` |

## Analytics (`apps/analytics`)

| Variable | Default | Notes |
|---|---|---|
| `ANALYTICS_MAX_BODY_BYTES` | `26214400` | Request body limit (413 above it) |

## Database tooling (`packages/database`)

| Variable | Notes |
|---|---|
| `DATABASE_URL` | Target of `migrate:deploy` / `migrate:offline` |
| `SHADOW_DATABASE_URL` | Disposable database used by `schema-diff.cjs` (wiped on every run) |

## E2E (`apps/web/e2e`)

| Variable | Notes |
|---|---|
| `E2E_BASE_URL` | Defaults to `http://127.0.0.1:3000` |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE` | Use a system Chrome when Playwright's browser download is unavailable |
