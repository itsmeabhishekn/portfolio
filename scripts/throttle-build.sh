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

# Stamp every script the page loads with this build's version (?v=…). Cloudflare tells browsers to keep
# .js files for hours, and a new page running an old cached game.js stops at "Loading…" with every button grey.
# All game files load through pack() in index.html (s.src=name), plus the preload tag and Three.js.
V="$(cat "$OUT/game.js" "$OUT/three.min.js" "$OUT"/packs/*.js | sha256sum | cut -c1-10)"
for want in 's.src=name;' '<link rel="preload" as="script" href="game.js">' '<script src="three.min.js"></script>'; do
  if [[ "$(grep -cF "$want" "$OUT/index.html")" != 1 ]]; then
    echo "Expected one '$want' in throttle/index.html to add the version to; it changed." >&2
    exit 1
  fi
done
sed -i.bak \
  -e "s#s.src=name;#s.src=name+'?v=${V}';#" \
  -e "s#<link rel=\"preload\" as=\"script\" href=\"game.js\">#<link rel=\"preload\" as=\"script\" href=\"game.js?v=${V}\">#" \
  -e "s#<script src=\"three.min.js\"></script>#<script src=\"three.min.js?v=${V}\"></script>#" \
  "$OUT/index.html" && rm "$OUT/index.html.bak"
echo "Throttle Club built into out/throttle/ (version ${V})"
