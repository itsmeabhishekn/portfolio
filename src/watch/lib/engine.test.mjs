// node --test src/watch/lib/engine.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addMonths, addToPool, buildRows, dueRewatches, guessViewing, newSeasons, nextBrowse, nextQuestions, recommend, staleEntries,
} from "./engine.ts";

const TODAY = "2026-12-29";
const title = (id, over = {}) => ({
  media: "movie", id, title: `T${id}`, released: "2015-01-01", poster: null, backdrop: null, genres: [18], lang: "en",
  score: 7, votes: 5000, overview: "", ...over,
});
const entry = (id, rating, over = {}, meta = {}) => {
  const m = title(id, { media: over.media ?? "movie", ...meta });
  return {
    media: m.media, tmdb_id: id, state: rating ? "seen" : "unseen", rating, viewings: rating ? [{ on: "2020-01-01", about: true }] : [],
    seasons_seen: null, snoozed_until: null, muted: false, picked_at: null, meta: m, meta_at: "2026-12-28T00:00:00Z", ...over,
  };
};
const ids = (rows) => rows.map((r) => r.entry?.tmdb_id ?? r.title?.id ?? r.tmdb_id);

test("month arithmetic keeps to the end of short months", () => {
  assert.equal(addMonths("2024-02-29", 12), "2025-02-28");
  assert.equal(addMonths("2026-01-31", -2), "2025-11-30");
});

test("guesses a viewing near release, within ten years and never in the future", () => {
  assert.equal(guessViewing(title(1, { released: "2020-03-10" }), TODAY).on, "2020-09-10");
  assert.equal(guessViewing(title(1, { released: "1972-03-14" }), TODAY).on, "2016-12-29");
  assert.equal(guessViewing(title(1, { released: "2026-12-01" }), TODAY).on, TODAY);
  assert.ok(guessViewing(title(1, { released: "" }), TODAY).on < TODAY);
});

test("rewatch: loved after 2 years, liked after 4, disliked never", () => {
  const seen = (on) => ({ viewings: [{ on, about: false }] });
  const due = (rating, on, over) => dueRewatches([entry(1, rating, { ...seen(on), ...over })], TODAY).length === 1;
  assert.equal(due("loved", "2024-12-29"), true);
  assert.equal(due("loved", "2024-12-30"), false);
  assert.equal(due("liked", "2024-01-01"), false);
  assert.equal(due("liked", "2022-12-29"), true);
  assert.equal(due("disliked", "2010-01-01"), false);
  assert.equal(due("loved", "2010-01-01", { muted: true }), false);
  assert.equal(due("loved", "2010-01-01", { snoozed_until: "2027-01-01" }), false);
  assert.equal(due("loved", "2010-01-01", { snoozed_until: TODAY }), true);
  assert.equal(
    due("loved", "x", { viewings: [{ on: "2026-01-01", about: false }, { on: "2010-01-01", about: true }] }), false,
    "the latest viewing counts, whatever the order",
  );
});

test("a new season is offered instead of a rewatch", () => {
  const show = entry(1, "loved", { media: "tv", seasons_seen: 2 }, { seasons: 3 });
  assert.deepEqual(ids(newSeasons([show], TODAY)), [1]);
  assert.equal(dueRewatches([show], TODAY).length, 0);
  assert.equal(newSeasons([{ ...show, seasons_seen: 3 }], TODAY).length, 0);
  assert.equal(newSeasons([{ ...show, seasons_seen: null }], TODAY).length, 0);
});

test("recommends what is tied to loved titles, and never what was seen or refused", () => {
  const loved = entry(1, "loved");
  const hated = entry(2, "disliked", {}, { genres: [27] });
  const pool = addToPool(new Map(), [title(10), title(1), title(13)], [
    { from: "movie:1", items: [{ relation: "director", title: title(11) }] },
    { from: "movie:2", items: [{ relation: "similar", title: title(12, { genres: [27] }) }] },
  ]);
  const picks = recommend(pool, [loved, hated, entry(13, null, { state: "skip" })], { 18: "Drama" }, 10);
  assert.deepEqual(ids(picks), [11, 10, 12]);
  assert.equal(picks[0].reason, "Same director as T1, which you loved");
  assert.equal(picks[1].reason, "You tend to like drama");
});

test("rows: a title appears once, small groups are left out, nothing answered shows", () => {
  const loved = entry(1, "loved");
  const related = Array.from({ length: 20 }, (_, i) => ({ relation: "similar", title: title(100 + i) }));
  const shows = Array.from({ length: 6 }, (_, i) => title(200 + i, { media: "tv", genres: [35] }));
  const pool = addToPool(new Map(), [title(1), ...shows, title(300, { genres: [99], lang: "fr" })], [{ from: "movie:1", items: related }]);
  const rows = buildRows(pool, [loved, entry(100, null, { state: "skip" })], { 18: "Drama" }, (c) => c, TODAY);
  const all = rows.flatMap((r) => ids(r.picks));
  assert.equal(new Set(all).size, all.length);
  assert.ok(!all.includes(1) && !all.includes(100));
  assert.equal(rows[0].id, "top");
  assert.ok(rows.some((r) => r.heading === "Because you loved T1"));
  assert.ok(rows.slice(1).every((r) => r.picks.length >= 5));
  assert.deepEqual(buildRows(new Map(), [], {}, (c) => c, TODAY), []);
});

test("titles stored without wide artwork are refreshed", () => {
  const old = entry(9, "loved");
  delete old.meta.backdrop;
  assert.deepEqual(ids(staleEntries([entry(8, "loved"), old], Date.parse("2026-12-29"), 5)), [9]);
});

test("a title answered 'not seen' can still be recommended", () => {
  assert.deepEqual(ids(recommend(new Map(), [entry(5, null)], {}, 5)), [5]);
});

test("asks about sequels first and never twice", () => {
  const pool = addToPool(new Map(), [title(20, { votes: 30000 }), title(1)], [
    { from: "movie:1", items: [{ relation: "series", title: title(21, { votes: 500 }) }] },
  ]);
  assert.deepEqual(ids(nextQuestions(pool, [entry(1, "loved")], 5)), [21, 20]);
});

test("asks in the languages that get a yes", () => {
  const answers = [1, 2, 3, 4].flatMap((n) => [entry(n, "liked", {}, { lang: "ml" }), entry(100 + n, null, {}, { lang: "en" })]);
  const pool = addToPool(new Map(), [title(30, { lang: "en", votes: 9000 }), title(31, { lang: "ml", votes: 300 })]);
  assert.equal(nextQuestions(pool, answers, 1)[0].title.id, 31);
  assert.equal(nextBrowse(answers, 1, TODAY)[0].lang, "ml");
});

test("browse requests stay within the function's limit", () => {
  for (let round = 0; round < 40; round++) {
    for (const entries of [[], [entry(1, "loved")]]) {
      const queries = nextBrowse(entries, round, TODAY);
      assert.ok(queries.length <= 10 && queries.every((q) => q.lang && q.page >= 1));
    }
  }
});

test("series are refreshed after two weeks, films after four months", () => {
  const at = (days) => new Date(Date.parse("2026-12-29") - days * 86_400_000).toISOString();
  const rows = [
    entry(1, "loved", { media: "tv", meta_at: at(15) }), entry(2, "loved", { meta_at: at(15) }), entry(3, "loved", { meta_at: at(121) }),
  ];
  assert.deepEqual(ids(staleEntries(rows, Date.parse("2026-12-29"), 5)), [3, 1]);
});
