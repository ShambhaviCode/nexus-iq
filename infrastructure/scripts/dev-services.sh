#!/usr/bin/env bash
# Starts PostgreSQL 16 and Redis 7 natively for environments without a Docker daemon.
# With Docker available, prefer: docker compose -f infrastructure/docker/docker-compose.yml up -d postgres redis
set -euo pipefail

PG_PORT="${PG_PORT:-5432}"
REDIS_PORT="${REDIS_PORT:-6379}"
PG_DATA="${PG_DATA:-/tmp/nexus-pgdata}"
PG_BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
DB_USER="${DB_USER:-nexus}"
DB_PASSWORD="${DB_PASSWORD:-nexus_dev_password}"
DATABASES=("nexus" "nexus_test")

run_as_pg() {
  if [ "$(id -u)" = "0" ]; then su postgres -c "$*"; else bash -c "$*"; fi
}

start() {
  [ -x "$PG_BIN/pg_ctl" ] || { echo "PostgreSQL binaries not found (set PG_BIN)"; exit 1; }
  command -v redis-server >/dev/null || { echo "redis-server not found"; exit 1; }

  if ! "$PG_BIN/pg_isready" -h 127.0.0.1 -p "$PG_PORT" -q; then
    if [ ! -s "$PG_DATA/PG_VERSION" ]; then
      mkdir -p "$PG_DATA"
      [ "$(id -u)" = "0" ] && chown postgres:postgres "$PG_DATA"
      run_as_pg "$PG_BIN/initdb -D $PG_DATA -U postgres --auth-local=trust --auth-host=scram-sha-256 -E UTF8 --pwfile=<(echo postgres) >/dev/null"
    fi
    run_as_pg "$PG_BIN/pg_ctl -D $PG_DATA -l $PG_DATA/server.log -o '-p $PG_PORT -k /tmp' -w start >/dev/null"
  fi
  echo "postgres: ready on $PG_PORT"

  # Role + databases (idempotent). Uses local socket trust auth as the postgres superuser.
  run_as_pg "psql -h /tmp -p $PG_PORT -U postgres -v ON_ERROR_STOP=1 -q" <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '$DB_USER') THEN
    CREATE ROLE $DB_USER LOGIN PASSWORD '$DB_PASSWORD' CREATEDB;
  END IF;
END \$\$;
SQL
  for db in "${DATABASES[@]}"; do
    exists=$(run_as_pg "psql -h /tmp -p $PG_PORT -U postgres -Atc \"SELECT 1 FROM pg_database WHERE datname='$db'\"")
    [ "$exists" = "1" ] || run_as_pg "psql -h /tmp -p $PG_PORT -U postgres -qc 'CREATE DATABASE $db OWNER $DB_USER'"
  done
  echo "postgres: databases ${DATABASES[*]} owned by $DB_USER"

  if ! redis-cli -p "$REDIS_PORT" ping >/dev/null 2>&1; then
    redis-server --daemonize yes --port "$REDIS_PORT" --save '' --appendonly no >/dev/null
    for _ in $(seq 1 20); do redis-cli -p "$REDIS_PORT" ping >/dev/null 2>&1 && break; sleep 0.2; done
  fi
  echo "redis: $(redis-cli -p "$REDIS_PORT" ping) on $REDIS_PORT"
}

stop() {
  run_as_pg "$PG_BIN/pg_ctl -D $PG_DATA -m fast stop" || true
  redis-cli -p "$REDIS_PORT" shutdown nosave 2>/dev/null || true
}

status() {
  "$PG_BIN/pg_isready" -h 127.0.0.1 -p "$PG_PORT" || true
  redis-cli -p "$REDIS_PORT" ping || true
}

case "${1:-start}" in
  start) start ;;
  stop) stop ;;
  status) status ;;
  *) echo "usage: $0 {start|stop|status}"; exit 2 ;;
esac
