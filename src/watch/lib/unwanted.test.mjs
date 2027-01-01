// node --test src/watch/lib/unwanted.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { isUnwanted } from "./unwanted.ts";

const film = (id, title = "X", over = {}) => ({ media: "movie", id, title, lang: "en", ...over });

test("Star Wars, Marvel and DC are out, by id or by name", () => {
  for (const id of [11, 140607, 24428, 299534, 155, 475557, 9806]) assert.ok(isUnwanted(film(id)), String(id));
  assert.ok(isUnwanted(film(82856, "X", { media: "tv" })));
  assert.ok(isUnwanted(film(99999999, "Batman Returns Again")));
});

test("other films stay, also ones with the same number as a series", () => {
  for (const id of [603, 27205, 11324, 244049]) assert.ok(!isUnwanted(film(id)), String(id));
  assert.ok(!isUnwanted(film(82856)));
  assert.ok(!isUnwanted(film(99999999, "Superman", { lang: "ml" })));
});
