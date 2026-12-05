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

## Not yet used (later phases)
`ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `ANALYTICS_BASE_URL`, `SENTRY_DSN`, `OTEL_EXPORTER_OTLP_ENDPOINT`. They will be added to the schema when the code that reads them lands. None are read today.
