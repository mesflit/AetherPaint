#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"

PYTHON_BIN="python3"
if [ -x "$ROOT/backend/.venv/bin/python" ]; then
  PYTHON_BIN="$ROOT/backend/.venv/bin/python"
fi

echo "Starting AetherPaint Local AI Bridge ($PYTHON_BIN) on http://127.0.0.1:7865 ..."
"$PYTHON_BIN" "$ROOT/backend/run.py" --host 127.0.0.1 --port 7865 &
BRIDGE_PID=$!
trap 'kill $BRIDGE_PID 2>/dev/null || true' EXIT

cd "$ROOT/frontend"
if command -v npm >/dev/null 2>&1; then
  [ -d node_modules ] || npm install
  npm run dev
elif command -v deno >/dev/null 2>&1; then
  deno install
  deno task dev
else
  echo "Neither npm nor deno found. Serving built frontend via Python Bridge at http://127.0.0.1:7865"
  wait $BRIDGE_PID
fi
