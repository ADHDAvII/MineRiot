#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

port_open() {
  python3 - "$1" <<'PY'
import socket, sys
port = int(sys.argv[1])
with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
    s.settimeout(0.4)
    sys.exit(0 if s.connect_ex(("127.0.0.1", port)) == 0 else 1)
PY
}

if ! port_open 8787; then
  nohup python3 "$ROOT_DIR/telemetry-suite/dashboard_server.py" --host 0.0.0.0 --port 8787 \
    >/tmp/mineriot-backend.log 2>&1 </dev/null &
fi

if ! port_open 3000; then
  nohup npm --prefix "$ROOT_DIR" run dev >/tmp/mineriot-vite.log 2>&1 </dev/null &
fi

for _ in $(seq 1 20); do
  if port_open 8787 && port_open 3000; then
    break
  fi
  sleep 0.5
done

echo "MINERIOT Codespace services: backend(8787)=$(port_open 8787 && echo UP || echo STARTING), vite(3000)=$(port_open 3000 && echo UP || echo STARTING)"
