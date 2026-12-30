#!/usr/bin/env bash
set -euo pipefail

URL="${AQUA_URL:-http://127.0.0.1:4173/?kiosk=1}"
PROFILE="${XDG_STATE_HOME:-$HOME/.local/state}/aqua-os-browser"
mkdir -p "$PROFILE"

ready() {
  if command -v curl >/dev/null 2>&1; then curl -fsS -o /dev/null "$URL"
  else python3 -c "import urllib.request,sys; urllib.request.urlopen(sys.argv[1], timeout=2)" "$URL"; fi
}
for _ in $(seq 1 60); do ready 2>/dev/null && break; sleep 1; done

for b in chromium-browser chromium google-chrome-stable google-chrome; do
  if command -v "$b" >/dev/null 2>&1; then
    exec "$b" --kiosk "$URL" \
      --user-data-dir="$PROFILE" \
      --ozone-platform-hint=auto \
      --noerrdialogs --no-first-run --disable-infobars \
      --disable-session-crashed-bubble --disable-translate \
      --overscroll-history-navigation=0 --disable-pinch
  fi
done
if command -v firefox >/dev/null 2>&1; then
  exec firefox --kiosk --profile "$PROFILE" "$URL"
fi
echo "AQUA OS: no se encontró Chromium, Chrome ni Firefox" >&2
exit 1
