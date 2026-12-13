#!/usr/bin/env bash
# Start Concept Dials: Gemma 3 270M + Gemma Scope 2 on this laptop at http://127.0.0.1:8792
# Extra flags go to server.py, e.g. ./start.sh --selftest
set -euo pipefail
cd "$(dirname "$0")"
PY="${PYTHON:-}"
if [ -z "$PY" ]; then
  for c in python3.11 python3 python; do
    if command -v "$c" >/dev/null 2>&1 && "$c" -c "import torch, transformers, safetensors" >/dev/null 2>&1; then PY="$c"; break; fi
  done
fi
if [ -z "$PY" ]; then
  echo "Need a Python with torch + transformers>=5 + safetensors (pip install torch transformers safetensors), or set PYTHON=/path/to/python" >&2
  exit 1
fi
export HF_HUB_OFFLINE="${HF_HUB_OFFLINE:-1}"
exec "$PY" server.py "$@"
