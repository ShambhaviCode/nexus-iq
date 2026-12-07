# Nexus IQ

**Evidence-grounded esports intelligence for professional League of Legends teams.**
Opponent scouting, macro analytics, a Fearless Draft studio and an AI coach that can only cite deterministic, sample-sized evidence.

> Every number comes from tested, deterministic analytics and is shown with its sample size, coverage and confidence. The AI layer never computes statistics; it selects tools, cites evidence ids, and the server — not the model — decides confidence.

## What's inside

| Area | Highlights |
|---|---|
| **Opponent intelligence** | Team & player profiles, champion pools, draft tendencies, objective control, gold/tempo, match history with provenance |
| **Macro analytics** | Per-minute gold-difference curves with 95% CIs, objective timing distributions, early/mid/late phase analysis, team comparison & head-to-head |
| **Fearless Draft studio** | Rules engine (`@nexus/draft-engine`): configurable sequences, BO1/3/5, Soft/Hard Fearless across games, uniqueness, roles, undo, saved scenarios (replay-validated), comparison, opponent comfort picks |
| **AI coach** | Claude tool calling over deterministic tools only, structured output validated server-side, citation + numeric-grounding checks with a repair round, server-computed confidence, full audit (prompt version, tool calls, evidence) |
| **Reports** | Print-ready scouting reports assembled from analytics, optional evidence-grounded AI summary |
| **Data** | JSON/CSV import via BullMQ, idempotent & deduplicated, data-quality issues, provenance on every match; clearly-labelled synthetic demo dataset; GRID adapter reports its real status |
| **Platform** | Argon2id, rotating refresh tokens with reuse detection, immediate session revocation, workspace RBAC enforced at the service and database level (composite tenant FKs), Redis rate limiting, CSRF, CSP, audit log, OpenTelemetry, Sentry, pino |

## Architecture

```
apps/web        Next.js 16 · React 19 · Tailwind 4 · shadcn/ui (Radix) · TanStack Query · RHF+Zod · Motion · ECharts · D3
apps/api        NestJS 12 · Prisma 7 (PostgreSQL 16) · Redis 7 · BullMQ · Swagger · Anthropic SDK · OTel · Sentry
apps/analytics  FastAPI · Pydantic · pandas · Polars · NumPy · SciPy  (stateless; deterministic metrics)
packages/       shared (Zod contracts) · draft-engine · database (Prisma schema/migrations) · config
```
Details: [`docs/architecture/ARCHITECTURE.md`](docs/architecture/ARCHITECTURE.md), [`DATABASE_SCHEMA.md`](docs/architecture/DATABASE_SCHEMA.md), [`ANALYTICS_CONTRACT.md`](docs/architecture/ANALYTICS_CONTRACT.md).

## Quick start (local, no Docker)

Requirements: Node ≥ 22.18, pnpm 10, Python 3.13 + [uv](https://docs.astral.sh/uv/), PostgreSQL 16, Redis 7.

```bash
pnpm install
pnpm --filter @nexus/database generate          # Prisma client (offline alternative: generate:offline)
pnpm build
(cd apps/analytics && uv sync)
bash infrastructure/scripts/dev-stack.sh start  # services → migrate → analytics :8000 → API :4000 → web :3000
```
Open http://127.0.0.1:3000 → create an account → **Data → Load demo dataset**. API docs: http://127.0.0.1:4000/docs.
Set `ANTHROPIC_API_KEY` before starting to enable the AI coach. All variables: [`docs/engineering/ENVIRONMENT.md`](docs/engineering/ENVIRONMENT.md).

With Docker: `JWT_ACCESS_SECRET=... docker compose -f infrastructure/docker/docker-compose.yml up` (then run the `migrate` service once).

## Tests & quality gates

```bash
pnpm typecheck && pnpm lint && pnpm test            # TS packages (unit + API e2e on in-memory persistence)
pnpm --filter @nexus/api test:integration           # API against PostgreSQL + Redis + analytics service
(cd apps/analytics && uv run ruff check . && uv run pytest -q)
pnpm --filter @nexus/web test:e2e                   # Playwright: full user journey against the running stack
```
CI (`.github/workflows/ci.yml`) runs all of the above plus Prisma `migrate deploy` on an empty database, a schema-drift check and Docker image builds.

## Deployment

Free demo: [Deploy to Render](https://render.com/deploy?repo=https://github.com/ShambhaviCode/nexus-iq) (needs a free Postgres `DATABASE_URL`; see DEPLOYMENT.md §8).
AWS Amplify (web) + ECS Fargate (api, worker, analytics) + RDS + ElastiCache: [`docs/engineering/DEPLOYMENT.md`](docs/engineering/DEPLOYMENT.md).

## Data sources
JSON/CSV import and a synthetic demo dataset work today. GRID (official LoL esports data) is integrated as a status-reporting adapter only until an API key and documentation are available: [`docs/engineering/DATA_SOURCES.md`](docs/engineering/DATA_SOURCES.md).

## Docs
Product spec · design · demo script: `docs/product/` — Engineering plan & status: [`docs/engineering/IMPLEMENTATION_PLAN.md`](docs/engineering/IMPLEMENTATION_PLAN.md)

## License
MIT — see [LICENSE](LICENSE).
