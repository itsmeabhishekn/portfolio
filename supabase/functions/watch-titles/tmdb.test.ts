// node --test supabase/functions/watch-titles/tmdb.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { keyPeople, mergeRelated, toDetailedTitle, toExtras, toNewFilm, toServices, toTitle, toTitles } from "./tmdb.ts";

const film = (id: number, over = {}) => ({ id, title: `F${id}`, release_date: "2020-01-01", genre_ids: [18], original_language: "ml", ...over });

test("drops people, adult titles and nameless rows", () => {
  assert.deepEqual(toTitles([{ id: 1, media_type: "person", name: "X" }, film(2, { adult: true }), { id: 3 }], "movie"), []);
  assert.equal(toTitles(undefined).length, 0);
});

test("series genres become film genres", () => {
  assert.deepEqual(toTitle({ id: 1, name: "S", genre_ids: [10765, 18] }, "tv")!.genres, [878, 14, 18]);
});

test("counts only seasons that are out, without specials", () => {
  const seasons = [
    { season_number: 0, air_date: "2019-01-01" }, { season_number: 1, air_date: "2020-01-01" },
    { season_number: 2, air_date: "2027-05-01" }, { season_number: 3, air_date: null },
  ];
  assert.equal(toDetailedTitle({ id: 1, name: "S", genres: [{ id: 18 }], seasons }, "tv", "2026-12-29")!.seasons, 1);
});

test("related titles: strongest tie wins, no repeats, nothing unreleased", () => {
  const t = (id: number, over = {}) => toTitle(film(id, over), "movie")!;
  const merged = mergeRelated(t(1), [
    { relation: "series", titles: [t(1), t(2), t(9, { release_date: "2028-01-01" })] },
    { relation: "similar", titles: [t(2), t(3)] },
  ], "2026-12-29");
  assert.deepEqual(merged.map((r) => [r.relation, r.title.id]), [["series", 2], ["similar", 3]]);
});

test("prefers an official trailer, and copes with none", () => {
  const video = (key: string, type: string, official = false, site = "YouTube") => ({ key, type, official, site });
  const results = [video("teaser1", "Teaser", true), video("vimeo01", "Trailer", true, "Vimeo"), video("fanmade", "Trailer"), video("officia", "Trailer", true)];
  assert.equal(toExtras({ videos: { results } }).trailer, "officia");
  assert.equal(toExtras({ videos: { results: [video("clip001", "Clip", true)] } }).trailer, null);
  assert.deepEqual(toExtras({ created_by: [{ name: "V" }] }), { trailer: null, director: "V", cast: [], services: [] });
});

test("finds the director and the lead", () => {
  const credits = { crew: [{ id: 5, job: "Editor" }, { id: 6, job: "Director" }], cast: [{ id: 7 }, { id: 8 }] };
  assert.deepEqual(keyPeople({ credits }), { director: 6, lead: 7 });
  assert.deepEqual(keyPeople({}), { director: null, lead: null });
});

const streaming = (over = {}) => ({ "watch/providers": { results: { IN: { flatrate: [{ provider_name: "Netflix", logo_path: "/n.jpg" }, { provider_name: "Netflix basic with Ads" }], rent: [{ provider_name: "Shop" }], ...over } } } });

test("services: India only, no rentals, and each service once", () => {
  assert.deepEqual(toServices(film(1, streaming({ ads: [{ provider_name: "Sun Nxt Amazon Channel" }] }))), [{ name: "Netflix", logo: "/n.jpg" }, { name: "Sun Nxt", logo: null }]);
  assert.deepEqual(toServices({ "watch/providers": { results: { US: { flatrate: [{ provider_name: "Hulu" }] } } } }), []);
});

test("a new film needs a service, and only a past streaming date in India counts", () => {
  const dates = (...release_dates: { type: number; release_date: string }[]) => ({ release_dates: { results: [{ iso_3166_1: "IN", release_dates }] } });
  const since = (over: object) => toNewFilm(film(1, { ...streaming(), ...over }), "2026-12-29")?.since;
  assert.equal(toNewFilm(film(1), "2026-12-29"), null);
  assert.equal(since(dates({ type: 3, release_date: "2026-10-01T00:00:00Z" }, { type: 4, release_date: "2026-11-20T00:00:00Z" })), "2026-11-20");
  assert.equal(since(dates({ type: 4, release_date: "2027-02-01T00:00:00Z" })), null);
});
