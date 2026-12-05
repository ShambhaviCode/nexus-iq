#!/usr/bin/env bash
# Boots the built API (dist) and exercises the definition-of-done flow over real HTTP:
# health → register → me → refresh → workspace access → cross-workspace rejection → reuse detection.
# Requires: built packages, migrated DATABASE_URL, reachable REDIS_URL, env for the API.
set -euo pipefail
PORT="${PORT:-4010}"
BASE="http://127.0.0.1:${PORT}"
H=(-H "content-type: application/json" -H "x-nexus-csrf: 1" -H "x-nexus-token-transport: body")

node apps/api/dist/src/main.js > /tmp/nexus-api-smoke.log 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null || true' EXIT
for _ in $(seq 1 40); do curl -fsS "$BASE/health/live" >/dev/null 2>&1 && break; sleep 0.25; done

fail() { echo "SMOKE FAIL: $*"; cat /tmp/nexus-api-smoke.log; exit 1; }
jsonget() { node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const v=JSON.parse(d)$1;process.stdout.write(String(v))})"; }
status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

curl -fsS "$BASE/health/ready" | grep -q '"status":"ok"' || fail "readiness"
echo "✔ health ready"

S=$RANDOM
A=$(curl -fsS "${H[@]}" -d "{\"email\":\"a$S@smoke.test\",\"password\":\"correct horse battery\",\"displayName\":\"A\",\"organizationName\":\"Smoke A $S\"}" "$BASE/v1/auth/register")
B=$(curl -fsS "${H[@]}" -d "{\"email\":\"b$S@smoke.test\",\"password\":\"correct horse battery\",\"displayName\":\"B\",\"organizationName\":\"Smoke B $S\"}" "$BASE/v1/auth/register")
A_AT=$(echo "$A" | jsonget .accessToken); A_RT=$(echo "$A" | jsonget .refreshToken); B_AT=$(echo "$B" | jsonget .accessToken)
echo "✔ registered two accounts"

curl -fsS -H "authorization: Bearer $A_AT" "$BASE/v1/auth/me" | grep -q "a$S@smoke.test" || fail "me"
echo "✔ authenticated /me"

L=$(curl -fsS "${H[@]}" -d "{\"email\":\"a$S@smoke.test\",\"password\":\"correct horse battery\"}" "$BASE/v1/auth/login")
[ -n "$(echo "$L" | jsonget .accessToken)" ] || fail "login"
echo "✔ login"

R=$(curl -fsS "${H[@]}" -d "{\"refreshToken\":\"$A_RT\"}" "$BASE/v1/auth/refresh")
A_AT2=$(echo "$R" | jsonget .accessToken)
echo "✔ refresh rotated"

WS=$(curl -fsS -H "authorization: Bearer $A_AT2" "$BASE/v1/workspaces" | jsonget '[0].id')
[ "$(status -H "authorization: Bearer $A_AT2" "$BASE/v1/workspaces/$WS")" = "200" ] || fail "own workspace"
echo "✔ authorized workspace access"

[ "$(status -H "authorization: Bearer $B_AT" "$BASE/v1/workspaces/$WS")" = "404" ] || fail "cross-workspace not rejected"
echo "✔ cross-workspace access rejected (404)"

[ "$(status "${H[@]}" -d "{\"refreshToken\":\"$A_RT\"}" "$BASE/v1/auth/refresh")" = "409" ] || fail "replay within grace not 409"
echo "✔ immediate replay of rotated token → 409 REFRESH_RACE (no new tokens issued)"

[ "$(status "$BASE/v1/workspaces")" = "401" ] || fail "unauthenticated not rejected"
echo "✔ unauthenticated request rejected"
echo "SMOKE OK"
