#!/usr/bin/env bash
# Starts the whole Nexus IQ stack locally without Docker:
#   PostgreSQL + Redis (native) → migrations → analytics (FastAPI :8000) → API (:4000) → web (:3000)
# Usage: bash infrastructure/scripts/dev-stack.sh [start|stop]   (EXTERNAL_SERVICES=1 to reuse running Postgres/Redis)
# Requires: built workspace packages (pnpm build), uv, a JWT secret in apps/api/.env or the environment.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LOG_DIR="${LOG_DIR:-/tmp/nexus-logs}"
mkdir -p "$LOG_DIR"

export DATABASE_URL="${DATABASE_URL:-postgresql://nexus:nexus_dev_password@127.0.0.1:5432/nexus}"
export REDIS_URL="${REDIS_URL:-redis://127.0.0.1:6379}"
export ANALYTICS_BASE_URL="${ANALYTICS_BASE_URL:-http://127.0.0.1:8000}"
export DEMO_DATASET_PATH="${DEMO_DATASET_PATH:-$ROOT/apps/analytics/fixtures/demo/demo-dataset.json}"
export COOKIE_PATH_PREFIX="${COOKIE_PATH_PREFIX:-/api}"
export JWT_ACCESS_SECRET="${JWT_ACCESS_SECRET:-$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")}"
export API_ORIGIN="${API_ORIGIN:-http://127.0.0.1:4000}"

wait_for() { for _ in $(seq 1 80); do curl -fsS "$1" >/dev/null 2>&1 && return 0; sleep 0.5; done; echo "timeout waiting for $1"; return 1; }

start() {
  # EXTERNAL_SERVICES=1: PostgreSQL and Redis are already provided (e.g. CI service containers, docker compose).
  if [ "${EXTERNAL_SERVICES:-0}" != "1" ]; then
    bash "$ROOT/infrastructure/scripts/dev-services.sh" start
  fi
  if [ "${OFFLINE_PRISMA:-0}" = "1" ]; then
    node "$ROOT/packages/database/scripts/migrate-offline.cjs"
  else
    pnpm --dir "$ROOT" --filter @nexus/database migrate:deploy
  fi
  (cd "$ROOT/apps/analytics" && setsid -f nohup uv run uvicorn nexus_analytics.main:app --host 127.0.0.1 --port 8000 > "$LOG_DIR/analytics.log" 2>&1 < /dev/null &)
  wait_for "$ANALYTICS_BASE_URL/health" && echo "analytics: up"
  (cd "$ROOT" && setsid -f nohup node apps/api/dist/src/main.js > "$LOG_DIR/api.log" 2>&1 < /dev/null &)
  wait_for "http://127.0.0.1:4000/health/ready" && echo "api: up (docs http://127.0.0.1:4000/docs)"
  (cd "$ROOT/apps/web" && setsid -f nohup npx next start --port 3000 > "$LOG_DIR/web.log" 2>&1 < /dev/null &)
  wait_for "http://127.0.0.1:3000/login" && echo "web: up http://127.0.0.1:3000"
}

stop() {
  pkill -f "apps/api/dist/src/main.js" || true
  pkill -f "uvicorn nexus_analytics" || true
  pkill -f "next start --port 3000" || true
  pkill -f "next-server" || true
}

case "${1:-start}" in start) start ;; stop) stop ;; *) echo "usage: $0 [start|stop]"; exit 2 ;; esac
