#!/usr/bin/env bash
# Build Throttle Club (the throttle/ submodule) into out/throttle/.
# The game has no bundler: tools/build.js joins src/ into game.js and, given a
# folder, writes a minified copy there with index.html and packs/.
# Three.js is served from our own origin instead of cdnjs.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GAME="$ROOT/throttle"
OUT="$ROOT/out/throttle"
THREE="$ROOT/node_modules/three/build/three.min.js"

if [[ ! -f "$GAME/tools/build.js" ]]; then
  echo "Missing $GAME. Run: git submodule update --init throttle" >&2
  exit 1
fi
if [[ ! -f "$THREE" ]]; then
  echo "Missing $THREE. Run npm install." >&2
  exit 1
fi

rm -rf "$OUT"
mkdir -p "$OUT"
# build.js also rewrites throttle/game.js; leave the submodule as it was.
cp "$GAME/game.js" "$ROOT/.throttle-game.js.bak"
trap 'mv "$ROOT/.throttle-game.js.bak" "$GAME/game.js"' EXIT
TERSER="$ROOT/node_modules/terser" node "$GAME/tools/build.js" "$OUT"

cp "$THREE" "$OUT/three.min.js"
CDN='https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js'
if ! grep -qF "$CDN" "$OUT/index.html"; then
  echo "Expected the cdnjs Three.js tag in throttle/index.html; it changed." >&2
  exit 1
fi
sed -i.bak "s#${CDN}#three.min.js#" "$OUT/index.html" && rm "$OUT/index.html.bak"
echo "Throttle Club built into out/throttle/"
