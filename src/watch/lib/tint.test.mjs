// node --test src/watch/lib/tint.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

// Without the browser part's import, so that Node can load it.
const code = stripTypeScriptTypes(readFileSync(new URL("./tint.ts", import.meta.url), "utf8")).replace(/^import .*$/m, "");
const { tintFrom } = await import(`data:text/javascript,${encodeURIComponent(code)}`);
const pixels = (...colours) => colours.flatMap((c) => [...c, 255]);

test("takes the hue of the strong colours, and stays dark", () => {
  assert.match(tintFrom(pixels([200, 20, 20], [90, 90, 90])), /^hsl\(0 \d+% 13%\)$/);
  assert.match(tintFrom(pixels([20, 20, 200], [10, 10, 10])), /^hsl\(240 \d+% 13%\)$/);
});

test("no tint from a grey poster, or from colours that cancel out", () => {
  assert.equal(tintFrom(pixels([10, 10, 10], [200, 200, 200])), null);
  assert.equal(tintFrom(pixels([255, 0, 0], [0, 255, 0], [0, 0, 255])), null);
});
