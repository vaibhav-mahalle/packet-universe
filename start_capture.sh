#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROXY_PORT="${PACKET_PROXY_PORT:-8080}"
API_PORT="${PACKET_API_PORT:-8765}"
CHROME_BIN="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
CHROME_PROFILE="/tmp/packet-transformer-chrome"
START_URL="${1:-https://en.wikipedia.org/wiki/Dog}"

cleanup() {
  if [[ -n "${MITM_PID:-}" ]]; then
    kill "${MITM_PID}" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

echo "Starting mitmdump capture engine on 127.0.0.1:${PROXY_PORT}..."
PACKET_API_PORT="${API_PORT}" mitmdump \
  --mode "regular@${PROXY_PORT}" \
  --set http3=true \
  --set connection_strategy=lazy \
  -s "${SCRIPT_DIR}/capture_addon.py" \
  -q &
MITM_PID=$!

for _ in $(seq 1 30); do
  if curl -sf "http://127.0.0.1:${API_PORT}/health" >/dev/null 2>&1; then
    break
  fi
  sleep 0.25
done

echo "Capture API live at http://127.0.0.1:${API_PORT}"
echo "Live SSE stream:  http://127.0.0.1:${API_PORT}/events"

if [[ -x "${CHROME_BIN}" ]]; then
  echo "Launching isolated Chrome routed through 127.0.0.1:${PROXY_PORT}..."
  "${CHROME_BIN}" \
    --user-data-dir="${CHROME_PROFILE}" \
    --proxy-server="http://127.0.0.1:${PROXY_PORT}" \
    --proxy-bypass-list="127.0.0.1;localhost" \
    --ignore-certificate-errors \
    --no-first-run \
    --no-default-browser-check \
    "http://127.0.0.1:${API_PORT}" \
    "${START_URL}" >/dev/null 2>&1 &
else
  echo "Chrome not found at ${CHROME_BIN}. Route any client via http://127.0.0.1:${PROXY_PORT}."
fi

echo "Press Ctrl+C to stop capture."
wait "${MITM_PID}"
