#!/usr/bin/env bash
# Copiaza aplicatia PWA construita (app/dist) in firmware/data pentru LittleFS.
# Utilizare:  tools/copy_app.sh [--build]   (--build ruleaza intai `npm run build` in app/)
set -euo pipefail
FW_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="$(cd "$FW_DIR/../app" && pwd)"
DIST="$APP_DIR/dist"
if [[ "${1:-}" == "--build" ]]; then
  (cd "$APP_DIR" && npm ci && npm run build)
fi
if [[ ! -f "$DIST/index.html" ]]; then
  echo "EROARE: $DIST/index.html lipseste. Construiti aplicatia: (cd app && npm run build)" >&2
  exit 1
fi
rm -rf "$FW_DIR/data"
mkdir -p "$FW_DIR/data"
cp -R "$DIST/." "$FW_DIR/data/"
# comprimare gzip (ESPAsyncWebServer serveste automat fisier.gz); originalele mari se sterg
find "$FW_DIR/data" -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.svg' -o -name '*.json' -o -name '*.webmanifest' \) -size +1k | while read -r f; do
  gzip -9 -k -f "$f"
  [[ "$(basename "$f")" == "index.html" ]] || rm -f "$f"
done
SIZE=$(du -sk "$FW_DIR/data" | cut -f1)
echo "OK: aplicatia copiata in firmware/data (${SIZE} KiB). Urmeaza: pio run -t uploadfs"
if (( SIZE > 1400 )); then echo "ATENTIE: depaseste partitia LittleFS (~1.5 MB)" >&2; fi
