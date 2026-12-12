#!/usr/bin/env bash
set -euo pipefail
PORT="${1:-8000}"
echo "Serving AI is like GF: Guide to neural weights editing. at http://127.0.0.1:${PORT}/deck/"
exec python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$(cd "$(dirname "$0")" && pwd)"
