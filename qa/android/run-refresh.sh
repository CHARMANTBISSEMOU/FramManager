#!/usr/bin/env bash
set -euo pipefail
node ../qa/android/seed-accounts.cjs
node ../qa/android/numeric-auth-proxy.cjs > ../qa/android/evidence/numeric-auth-proxy.log 2>&1 &
proxy=$!
trap 'kill "$proxy" || true' EXIT
for n in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:9199/health >/dev/null; then break; fi
  sleep 1
done
curl -fsS http://127.0.0.1:9199/health
python3 ../qa/android/native-refresh.py
