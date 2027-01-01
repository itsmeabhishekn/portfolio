// node --test src/watch/lib/engine.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addMonths, addToPool, buildRows, buildTaste, dueRewatches, isCrimeThriller, newSeasons, nextBrowse, nextQuestions, pickSeeds, reasonsFor, recommend, slideshow, staleEntries, wasSkipped, withoutGuess,
} from "./engine.ts";

const TODAY = "2026-12-29";
const title = (id, over = {}) => ({
  media: "movie", id, title: `T${id}`, released: "2015-01-01", poster: null, backdrop: null, genres: [18], lang: "en",
  score: 7, votes: 5000, overview: "", ...over,
});
const entry = (id, rating, over = {}, meta = {}) => {
  const m = title(id, { media: over.media ?? "movie", ...meta });
  return {
    media: m.media, tmdb_id: id, state: rating ? "seen" : "unseen", rating, viewings: rating ? [{ on: "2020-01-01", about: true, memory: 3 }] : [],
    seasons_seen: null, snoozed_until: null, muted: false, picked_at: null, meta: m, meta_at: "2026-12-28T00:00:00Z", ...over,
  };
};
const ids = (rows) => rows.map((r) => r.entry?.tmdb_id ?? r.title?.id ?? r.tmdb_id);

test("month arithmetic keeps to the end of short months", () => {
  assert.equal(addMonths("2024-02-29", 12), "2025-02-28");
  assert.equal(addMonths("2026-01-31", -2), "2025-11-30");
});

test("dates the app once guessed are dropped, chosen ones stay", () => {
  const kept = (on, released, over = {}) => withoutGuess(entry(1, "loved", { viewings: [{ on, about: true, ...over }] }, { released })).viewings.length === 1;
  assert.equal(kept("2020-09-10", "2020-03-10"), false, "six months after the release");
  assert.equal(kept("2016-12-28", "1972-03-14"), false, "ten years before the answer");
  assert.equal(kept("2016-12-28", "1972-03-14", { memory: 2 }), true);
  assert.equal(kept("2016-12-28", "1972-03-14", { about: false }), true);
  assert.equal(kept("2021-12-28", "1972-03-14"), true);
  const later = entry(1, "loved", { viewings: [{ on: "2017-06-01", about: true }], meta_at: "2027-06-01T00:00:00Z" });
  assert.equal(withoutGuess(later), later, "ten years, chosen after the app stopped guessing");
});

test("no rewatch without both a date and a memory score", () => {
  const due = (v) => dueRewatches([entry(1, "loved", { viewings: v ? [{ about: true, ...v }] : [] })], TODAY).length;
  assert.deepEqual([due(null), due({ on: "2015-01-01" }), due({ on: "", memory: 2 }), due({ on: "2015-01-01", memory: 2 })], [0, 0, 0, 1]);
});

test("rewatch: loved after 2 years, liked after 4, disliked never", () => {
  const seen = (on) => ({ viewings: [{ on, about: false, memory: 3 }] });
  const due = (rating, on, over) => dueRewatches([entry(1, rating, { ...seen(on), ...over })], TODAY).length === 1;
  assert.equal(due("loved", "2024-12-29"), true);
  assert.equal(due("loved", "2024-12-30"), false);
  assert.equal(due("liked", "2024-01-01"), false);
  assert.equal(due("liked", "2022-12-29"), true);
  assert.equal(due("disliked", "2010-01-01"), false);
  assert.equal(due("okay", "2010-01-01"), false);
  assert.equal(due("loved", "2010-01-01", { muted: true }), false);
  assert.equal(due("loved", "2010-01-01", { snoozed_until: "2027-01-01" }), false);
  assert.equal(due("loved", "2010-01-01", { snoozed_until: TODAY }), true);
  assert.equal(
    due("loved", "x", { viewings: [{ on: "2026-01-01", about: false, memory: 3 }, { on: "2010-01-01", about: true, memory: 3 }] }), false,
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

test("a rewatch comes sooner when barely remembered, later when every scene is", () => {
  const due = (on, memory) => dueRewatches([entry(1, "loved", { viewings: [{ on, about: true, memory }] })], TODAY).length === 1;
  assert.equal(due("2025-12-29", 1), true);
  assert.equal(due("2025-12-29", 3), false);
  assert.equal(due("2024-06-01", 3), true);
  assert.equal(due("2024-06-01", 5), false);
});

test("crime thrillers get a row and win over an equal title", () => {
  const crime = (id, over) => title(id, { genres: [80, 53], ...over });
  assert.ok(isCrimeThriller(crime(1)) && !isCrimeThriller(title(2, { genres: [80] })));
  assert.ok(isCrimeThriller(title(3, { media: "tv", genres: [80, 18] })) && !isCrimeThriller(title(4, { media: "tv", genres: [80, 35] })));
  const pool = addToPool(new Map(), [title(1), ...Array.from({ length: 14 }, (_, i) => crime(10 + i))]);
  const picks = recommend(pool, [], {}, 15);
  assert.equal(picks.at(-1).title.id, 1);
  assert.equal(picks[0].reason, "A crime thriller, your favourite kind");
  assert.equal(buildRows(pool, [], {}, (c) => c, TODAY)[1].heading, "Crime thrillers");
});

test("the slideshow takes turns between rows and skips titles without artwork", () => {
  const row = (id, ...titles) => ({ id, heading: id, picks: titles.map((t) => ({ title: t, score: 1, reason: "" })) });
  const art = (id) => title(id, { backdrop: "/x.jpg" });
  const slides = slideshow([row("a", art(1), art(2), art(3)), row("b", title(9), art(4))], 3);
  assert.deepEqual(ids(slides), [1, 4, 2]);
  assert.deepEqual(slideshow([], 5), []);
});

test("reasons: the best genre for it and the worst against, only with enough seen", () => {
  const names = { 80: "Crime", 27: "Horror" };
  const crime = [1, 2, 3].map((id) => entry(id, "liked", {}, { genres: [80] }));
  const horror = [4, 5, 6].map((id) => entry(id, "disliked", {}, { genres: [27] }));
  const texts = (t, all) => reasonsFor(t, all, names).map((r) => [r.good, r.text]);
  assert.deepEqual(texts(title(9, { genres: [80, 27] }), [...crime, ...horror]), [
    [true, "Crime: you liked all 3 you’ve seen"],
    [false, "Horror: you liked none of the 3 you’ve seen"],
  ]);
  assert.deepEqual(texts(title(9, { genres: [80] }), crime.slice(1)), []);
  assert.deepEqual(texts(title(9, { genres: [], score: 4 }), []), [[false, "Low rating from a lot of people"]]);
});

test("okay: counts as seen, and neither for nor against a genre", () => {
  const okay = [1, 2, 3].map((id) => entry(id, "okay", {}, { genres: [27] }));
  const taste = buildTaste(okay);
  assert.equal(taste.seen.size, 3);
  assert.equal(taste.genres.get(27), 0);
  assert.deepEqual(reasonsFor({ ...okay[0].meta, id: 50, genres: [27] }, okay, { 27: "Horror" }), []);
  assert.deepEqual(pickSeeds(okay, new Set(), 5, () => 0.5), []);
});

test("nothing answered or skipped is asked again", () => {
  const pool = addToPool(new Map(), [1, 2, 3, 4, 5].map((id) => title(id)));
  const skipped = entry(4, null, { muted: true });
  const entries = [entry(1, "okay"), entry(2, null), entry(3, null, { state: "skip" }), skipped];
  assert.deepEqual(ids(nextQuestions(pool, entries, 9)), [5]);
  // A skip is no answer: it does not count against the language, and the film can still be suggested.
  assert.ok(wasSkipped(skipped) && !wasSkipped(entries[1]));
  assert.equal(buildTaste([skipped]).langSeen.size, 0);
  assert.deepEqual(ids(recommend(pool, entries, {}, 9)).toSorted(), [2, 4, 5]);
});

test("the same film under two TMDB ids is asked and suggested once, a remake is not a copy", () => {
  const film = (id, over) => title(id, { title: "Drishyam", lang: "ml", released: "2013-12-19", ...over });
  const pool = addToPool(new Map(), [film(1, { votes: 500 }), film(2, { votes: 9000, title: "Drishyam!" }), film(3, { lang: "hi", released: "2015-07-31" })]);
  assert.deepEqual(ids(nextQuestions(pool, [], 9)).toSorted(), [2, 3]);
  const answered = [{ ...entry(1, null), meta: film(1) }];
  assert.deepEqual(ids(nextQuestions(pool, answered, 9)), [3]);
  assert.deepEqual(ids(recommend(pool, answered, {}, 9)).toSorted(), [1, 3]);
});

test("a director is left alone after a few times not seen, and never comes twice in a row", () => {
  // Two seen films by one director, each with links to the others. The rest is as famous, and by nobody in particular.
  const by = [10, 11, 12, 13, 14, 15].map((id) => title(id, { votes: 20000 }));
  const links = [1, 2].map((id) => ({ from: `movie:${id}`, items: by.map((t) => ({ relation: "director", title: t })) }));
  const pool = addToPool(new Map(), Array.from({ length: 20 }, (_, i) => title(100 + i, { votes: 12000 })), links);
  const seen = [entry(1, "loved"), entry(2, "liked")];
  const isBy = (id) => id >= 10 && id <= 15;
  for (const seed of ["a", "b", "c", "d"]) {
    const asked = ids(nextQuestions(pool, seen, 11, [], seed));
    assert.ok(asked.filter(isBy).length <= 2, `${seed}: ${asked}`);
    // Just answered: another one has to wait.
    const first = entry(10, null);
    assert.ok(!isBy(ids(nextQuestions(pool, [...seen, first], 1, ["movie:10"], seed))[0]));
    // Three times not seen: also after the wait, the others go first.
    const no = [...seen, first, entry(11, null), entry(12, null), entry(13, null)];
    assert.ok(!ids(nextQuestions(pool, no, 5, [], seed)).some(isBy));
  }
});

test("genres take turns", () => {
  const kinds = [28, 35, 27, 10749, 878];
  const films = kinds.flatMap((g, k) => Array.from({ length: 12 }, (_, i) => title(100 * k + i + 1, { genres: [g], votes: 9000 - 1500 * k })));
  const asked = nextQuestions(addToPool(new Map(), films), [], 10, [], "x").map((p) => p.title.genres[0]);
  assert.equal(new Set(asked.slice(0, 5)).size, 5);
  assert.ok(asked.every((g, i) => i === 0 || g !== asked[i - 1]));
});

test("a row has at most two films by a director", () => {
  const by = Array.from({ length: 6 }, (_, i) => title(10 + i, { score: 9 }));
  const pool = addToPool(new Map(), Array.from({ length: 20 }, (_, i) => title(100 + i)), [{ from: "movie:1", items: by.map((t) => ({ relation: "director", title: t })) }]);
  assert.equal(ids(recommend(pool, [entry(1, "loved")], {}, 10)).filter((id) => id < 20).length, 2);
});
