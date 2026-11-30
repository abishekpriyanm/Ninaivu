#!/usr/bin/env bash
# Render deck/ninaivu-deck.html to deck/Ninaivu-pitch-deck.pdf with headless Chrome.
# Usage: scripts/build-deck.sh          # draft: builds even with [placeholders]
#        scripts/build-deck.sh --final  # refuses to build while any placeholder remains
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/deck/ninaivu-deck.html"
OUT="$ROOT/deck/Ninaivu-pitch-deck.pdf"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"

# grep exits 1 when nothing matches; under pipefail that would stop the script once every placeholder is filled.
todos=$( { grep -o 'class="todo"' "$SRC" || true; } | wc -l | tr -d ' ')
if [ "$todos" -gt 0 ]; then
  echo "Placeholders left to fill in deck/ninaivu-deck.html: $todos"
  grep -n 'class="todo"' "$SRC" | sed 's/^/  line /' | cut -c1-140
  if [ "${1:-}" = "--final" ]; then
    echo "Not building the final PDF until every placeholder is filled." >&2
    exit 1
  fi
fi

"$CHROME" --headless=new --disable-gpu --no-pdf-header-footer \
  --virtual-time-budget=15000 --run-all-compositor-stages-before-draw \
  --print-to-pdf="$OUT" "file://$SRC" 2>/dev/null

size=$(du -k "$OUT" | cut -f1)
echo "Built $OUT (${size} KB). Hackathon limits: 30 pages, 10 MB."
