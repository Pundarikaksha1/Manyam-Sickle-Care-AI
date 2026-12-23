#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

echo "[1/3] Building frontend into backend/static..."
if [ ! -d "node_modules" ]; then
  npm ci
fi
npx vite build --outDir backend/static

echo "[2/3] Selecting Python environment..."
if [ -x "backend/.venv/bin/python" ]; then
  PYTHON_BIN="$ROOT_DIR/backend/.venv/bin/python"
elif [ -x ".venv/bin/python" ]; then
  PYTHON_BIN="$ROOT_DIR/.venv/bin/python"
else
  PYTHON_BIN="$(command -v python3 || command -v python)"
fi

echo "[3/3] Starting unified Manyam SickleCare AI server on http://127.0.0.1:${PORT:-8000} ..."
cd "$ROOT_DIR/backend"
export MANYAM_SERVE_STATIC=true
export TF_CPP_MIN_LOG_LEVEL=2
export TF_ENABLE_ONEDNN_OPTS=0
exec "$PYTHON_BIN" -m uvicorn main:app --host 0.0.0.0 --port "${PORT:-8000}"
