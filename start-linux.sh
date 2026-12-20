#!/bin/sh
# Serves the app on this computer at http://localhost:8765 so Chrome/Chromium can install it.
cd "$(dirname "$0")"
echo "Open http://localhost:8765 in Chrome or Chromium, then use the Install button in the address bar."
python3 -m http.server 8765 --bind 127.0.0.1
