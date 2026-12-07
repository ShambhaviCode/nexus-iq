# Deployment (AWS)

Status: deployment artefacts are written and the images are built in CI. **No AWS environment has been provisioned or deployed by this project** — the steps below are the intended production layout.

```
Route 53 ─▶ Amplify Hosting (apps/web, Next.js SSR) ──/api/* rewrite──▶ ALB ─▶ ECS Fargate: api (×2+)
                                                                              ├─ ECS Fargate: worker (BullMQ)
                                                                              └─ ECS Fargate: analytics (private, no public route)
                                       RDS PostgreSQL 16 ◀─┘   ElastiCache Redis 7 ◀─┘   Secrets Manager (JWT, DB, Anthropic, Sentry)
```

## 1. Data stores
- **RDS PostgreSQL 16** (Multi-AZ for production), private subnets, storage encryption on, automated backups ≥ 7 days. Create role `nexus` and database `nexus`.
- **ElastiCache Redis 7** (cluster mode disabled; TLS in transit → `rediss://` URL). Used for rate limiting, analytics cache, session revocation list and BullMQ.

## 2. Images (ECR)
CI builds all three; push from a release workflow:
```bash
docker build -f infrastructure/docker/api.Dockerfile --target runtime  -t $ECR/nexus-api:$SHA .
docker build -f infrastructure/docker/api.Dockerfile --target migrator -t $ECR/nexus-migrator:$SHA .
docker build -f infrastructure/docker/analytics.Dockerfile             -t $ECR/nexus-analytics:$SHA apps/analytics
```

## 3. Release: migrations first
Run the migrator as a one-off ECS task with `DATABASE_URL` → `prisma migrate deploy`. Migrations are forward-only; CI proves they apply to an empty database and match `schema.prisma`.

## 4. ECS services
| Service | Image / command | Env (non-secret) | Secrets | Scaling / health |
|---|---|---|---|---|
| api | `nexus-api` (`node dist/src/main.js`) | `NODE_ENV=production`, `PORT=4000`, `TRUST_PROXY_HOPS=1`, `CORS_ORIGINS=https://app.<domain>`, `COOKIE_PATH_PREFIX=/api`, `ANALYTICS_BASE_URL=http://analytics.internal:8000`, `WORKER_ENABLED=false`, `OTEL_EXPORTER_OTLP_ENDPOINT` | `DATABASE_URL`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `ANTHROPIC_API_KEY`, `SENTRY_DSN` | ALB target `/health/ready`; ≥2 tasks |
| worker | `nexus-api` with command `node dist/src/worker.js` | same as api | same as api | 1–2 tasks (BullMQ concurrency 1 per task) |
| analytics | `nexus-analytics` | — | — | Service Connect `analytics.internal:8000`; security group allows only api/worker |

## 5. Web (Amplify)
Connect the repo, Amplify picks up `amplify.yml` (monorepo root `apps/web`). Set `API_ORIGIN=https://api.<domain>` (ALB). Cookies are first-party because the browser only talks to the Amplify domain.

## 6. Security checklist
- Secrets only in Secrets Manager; rotate `JWT_ACCESS_SECRET` by deploying a new value (all sessions must re-login).
- `COOKIE_SECURE` is forced on in production; HSTS enabled by the API in production.
- WAF on the ALB (rate-based rule) in addition to the API's Redis rate limiting.
- RDS/ElastiCache/analytics reachable only from the ECS security group.
- Sentry data collection is minimal by default (see `apps/api/src/observability/instrument.ts`).

## 7. Observability
- Logs: pino JSON → CloudWatch (awslogs driver); every line carries `reqId`.
- Traces: OpenTelemetry → ADOT collector sidecar or any OTLP endpoint (`OTEL_EXPORTER_OTLP_ENDPOINT`).
- Errors: Sentry (`SENTRY_DSN`).

## 8. Free hackathon demo (Render Blueprint)

`render.yaml` deploys the demo on Render's free plan: web, API and analytics as Docker web services plus a free Key Value (Valkey) instance for Redis/BullMQ. AWS above remains the production path.

1. Create a free PostgreSQL database (e.g. Neon) and copy its connection string (with `sslmode=require`). Free Render Postgres is not used because it expires after 30 days.
2. Open `https://render.com/deploy?repo=https://github.com/ShambhaviCode/nexus-iq`, sign in with GitHub and apply the Blueprint.
3. When prompted, paste `DATABASE_URL`. `ANTHROPIC_API_KEY` is optional; without it the AI coach shows its "not configured" state.
4. The API applies migrations on start (`infrastructure/render/api.Dockerfile`), because free services have no pre-deploy jobs.

Limits to know: free services sleep after 15 minutes idle and take about a minute to wake, so open the web, API (`/health/live`) and analytics (`/health`) URLs a few minutes before a demo. Free web services cannot receive private-network traffic, so the services call each other on their public `onrender.com` URLs; if Render adds a suffix to a service name, update `API_ORIGIN` (then redeploy the web service, as it is baked in at build), `CORS_ORIGINS` and `ANALYTICS_BASE_URL`. The analytics service is publicly reachable but stateless and holds no data.
