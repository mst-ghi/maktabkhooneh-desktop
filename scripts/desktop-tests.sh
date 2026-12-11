#!/usr/bin/env bash
# Runs the Electron desktop integration suites inside a virtual X display.
# A window manager is required: without one, maximize/minimize are no-ops.
set -euo pipefail

if ! command -v openbox >/dev/null 2>&1; then
  echo "openbox is required for desktop tests (apt install openbox)" >&2
  exit 1
fi

openbox >/tmp/openbox.log 2>&1 &
WM_PID=$!
trap 'kill "$WM_PID" 2>/dev/null || true' EXIT
sleep 1

node scripts/codec-test.js
node scripts/smoke-test.js
