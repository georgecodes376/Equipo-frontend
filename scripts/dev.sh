#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
node "$ROOT/backend-mock/server.mjs" --port 8080 &
MOCK=$!
trap 'kill $MOCK 2>/dev/null || true' EXIT INT TERM
cd "$ROOT/frontend"
[ -d node_modules ] || npm install
npm run dev
