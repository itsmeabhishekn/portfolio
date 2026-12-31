// Film and series data for /watch/, from TMDB.
//
// The site is a static export, so it cannot hold the TMDB key. This function
// checks the caller is signed in and invited, then answers one of:
//   {"action": "search", "query": "drishyam"}                          -> {titles}
//   {"action": "browse", "queries": [{media, lang, page, ...}]}            -> {titles}
//   {"action": "details", "items": [{media, id}]}                       -> {details, failed}
//   {"action": "films", "ids": [27205]}                                 -> {titles}
//   {"action": "new", "lang": "ml"}                                     -> {films}
//
// Nothing about the person is sent to TMDB: only title, language and people ids, and the country India.
//
// Secrets (supabase secrets set ...):
//   TMDB_API_KEY      either kind from themoviedb.org/settings/api: "API Key" or "Read Access Token"
//   ALLOWED_ORIGINS   optional, comma separated, e.g. https://abhishekn.dev,http://localhost:3000
// SUPABASE_URL and SUPABASE_ANON_KEY are provided by Supabase.

import { createClient } from "@supabase/supabase-js";
import type { BrowseQuery, Media, NewFilm, Title, TitleDetails } from "@watch/lib/types";
import { edgeTelemetry } from "../_shared/telemetry.ts";
import { keyPeople, mergeRelated, REGION, toDetailedTitle, toExtras, toNewFilm, toTitle, toTitles } from "./tmdb.ts";

const telemetry = edgeTelemetry("watch-titles");

const MAX_ITEMS = 10;
const MAX_FILMS = 25;
/** How far back "new" goes: Indian films reach streaming one to three months after cinemas. */
const NEW_DAYS = 180;
const NEW_FILMS = 18;
const TIMEOUT_MS = 8_000;
/** Without this, TMDB leaves out trailers that are not in English. */
const VIDEO_LANGUAGES = "en,hi,ml,ta,te,kn,bn,mr,ko,ja,zh,es,fr,de,it,tr,null";
const LANG = /^[a-z]{2}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

class TmdbError extends Error {
  constructor(readonly status: number, path: string) {
    super(`TMDB answered ${status} for ${path}`);
  }
}

// deno-lint-ignore no-explicit-any
async function tmdb(path: string, params: Record<string, string | number> = {}): Promise<any> {
  const key = Deno.env.get("TMDB_API_KEY")!.trim();
  const url = new URL(`https://api.themoviedb.org/3${path}`);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, String(value));
  // The long token is a JWT and goes in a header; the short key is a parameter.
  const isToken = key.startsWith("eyJ");
  if (!isToken) url.searchParams.set("api_key", key);
  const res = await fetch(url, {
    headers: { Accept: "application/json", ...(isToken ? { Authorization: `Bearer ${key}` } : {}) },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) {
    await res.body?.cancel();
    throw new TmdbError(res.status, path);
  }
  return await res.json();
}

/** Extra lists make suggestions better, but a title is still useful without them. */
async function optional(work: Promise<Title[]> | null): Promise<Title[]> {
  try {
    return work ? await work : [];
  } catch (error) {
    telemetry.log("warn", (error as Error).message, { event: "related" });
    return [];
  }
}

async function search(query: string): Promise<Title[]> {
  const found = await tmdb("/search/multi", { query, include_adult: "false" });
  return toTitles(found.results);
}

async function browse({ media, lang, page, since, genres, minVotes }: BrowseQuery): Promise<Title[]> {
  const found = await tmdb(`/discover/${media}`, {
    page,
    include_adult: "false",
    sort_by: minVotes ? "vote_average.desc" : "vote_count.desc",
    ...(minVotes ? { "vote_count.gte": minVotes } : {}),
    ...(lang ? { with_original_language: lang } : {}),
    // Joined with commas, TMDB wants all of them.
    ...(genres ? { with_genres: genres.join(",") } : {}),
    ...(since ? { [media === "movie" ? "primary_release_date.gte" : "first_air_date.gte"]: since } : {}),
  });
  return toTitles(found.results, media);
}

async function details(media: Media, id: number, today: string): Promise<TitleDetails> {
  const raw = await tmdb(`/${media}/${id}`, {
    append_to_response: "recommendations,similar,credits,videos,watch/providers",
    include_video_language: VIDEO_LANGUAGES,
  });
  const title = toDetailedTitle(raw, media, today);
  if (!title) throw new TmdbError(404, `/${media}/${id}`);
  const { director, lead } = keyPeople(raw);
  const byPerson = (param: string, person: number) =>
    tmdb("/discover/movie", { [param]: person, sort_by: "vote_count.desc", include_adult: "false" })
      .then((found) => toTitles(found.results, "movie"));
  const [series, directed, starring] = await Promise.all([
    optional(raw.belongs_to_collection
      ? tmdb(`/collection/${raw.belongs_to_collection.id}`).then((c) => toTitles(c.parts, "movie"))
      : null),
    optional(director ? byPerson("with_crew", director) : null),
    optional(lead ? byPerson("with_cast", lead) : null),
  ]);
  const similar = [...toTitles(raw.recommendations?.results, media), ...toTitles(raw.similar?.results, media)];
  return {
    title,
    ...toExtras(raw),
    related: mergeRelated(title, [
      { relation: "series", titles: series },
      { relation: "director", titles: directed },
      { relation: "similar", titles: similar },
      { relation: "cast", titles: starring },
    ], today),
  };
}

/** What succeeded. One title TMDB has removed must not hide the others, but if all failed, say so. */
async function settle<T>(work: Promise<T>[]): Promise<T[]> {
  const results = await Promise.allSettled(work);
  const done = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  const firstError = results.find((r) => r.status === "rejected");
  if (done.length === 0 && firstError) throw firstError.reason;
  return done;
}

const films = async (ids: number[]): Promise<Title[]> =>
  (await settle(ids.map((id) => tmdb(`/movie/${id}`)))).flatMap((raw) => toTitle(raw, "movie") ?? []);

/** The most popular recent films in a language that can be streamed, newest first. */
async function newFilms(lang: string, today: string): Promise<NewFilm[]> {
  const from = new Date(Date.parse(today) - NEW_DAYS * 86_400_000).toISOString().slice(0, 10);
  const found = await tmdb("/discover/movie", {
    with_original_language: lang,
    watch_region: REGION,
    with_watch_monetization_types: "flatrate|free|ads",
    "primary_release_date.gte": from,
    "primary_release_date.lte": today,
    include_adult: "false",
    sort_by: "popularity.desc",
  });
  const ids: number[] = toTitles(found.results, "movie").slice(0, NEW_FILMS).map((t) => t.id);
  const raws = await settle(ids.map((id) => tmdb(`/movie/${id}`, { append_to_response: "watch/providers,release_dates" })));
  const day = (f: NewFilm) => f.since ?? f.title.released;
  return raws.flatMap((raw) => toNewFilm(raw, today) ?? []).sort((a, b) => day(b).localeCompare(day(a)));
}

const isMedia = (value: unknown): value is Media => value === "movie" || value === "tv";

const isId = (id: unknown): id is number => Number.isInteger(id) && (id as number) > 0;

// deno-lint-ignore no-explicit-any
const isItem = (item: any) => isMedia(item?.media) && isId(item.id);

// deno-lint-ignore no-explicit-any
const isBrowse = (q: any) =>
  isMedia(q?.media) && (q.lang === undefined || LANG.test(q.lang)) &&
  (q.minVotes === undefined || (Number.isInteger(q.minVotes) && q.minVotes > 0)) && Number.isInteger(q.page) && q.page >= 1 && q.page <= 500 &&
  (q.since === undefined || DATE.test(q.since)) &&
  (q.genres === undefined || (Array.isArray(q.genres) && q.genres.length > 0 && q.genres.length <= 5 && q.genres.every(Number.isInteger)));

function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = (Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map((o) => o.trim()).filter(Boolean);
  const allowOrigin = allowed.length === 0 ? "*" : origin && allowed.includes(origin) ? origin : allowed[0];
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

Deno.serve(telemetry.serve(async (req) => {
  const cors = corsHeaders(req.headers.get("Origin"));
  const reply = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "POST only" });

  const asUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    auth: { persistSession: false },
  });
  // The same check as RLS. It reads the caller's token, so no token means no.
  const { data: allowed, error: allowError } = await asUser.rpc("watch_is_allowed");
  if (allowError || allowed !== true) return reply(403, { error: "This account is not invited to the watch log." });

  if (!Deno.env.get("TMDB_API_KEY")) {
    telemetry.log("error", "TMDB_API_KEY is not set", { event: "config", outcome: "misconfigured" });
    return reply(500, { error: "TMDB_API_KEY is not set on the function." });
  }

  const body = await req.json().catch(() => null);
  try {
    if (body?.action === "search" && typeof body.query === "string" && body.query.trim()) {
      return reply(200, { titles: await search(body.query.trim().slice(0, 100)) });
    }
    const today = new Date().toISOString().slice(0, 10);
    if (body?.action === "new" && LANG.test(body.lang)) return reply(200, { films: await newFilms(body.lang, today) });
    if (body?.action === "films" && Array.isArray(body.ids) && body.ids.length > 0 && body.ids.length <= MAX_FILMS && body.ids.every(isId)) {
      return reply(200, { titles: await films(body.ids) });
    }
    const list = body?.action === "browse" ? body.queries : body?.action === "details" ? body.items : null;
    if (!Array.isArray(list) || list.length === 0 || list.length > MAX_ITEMS) return reply(400, { error: "Bad request." });

    if (body.action === "browse") {
      if (!list.every(isBrowse)) return reply(400, { error: "Bad request." });
      return reply(200, { titles: (await Promise.all(list.map(browse))).flat() });
    }

    if (!list.every(isItem)) return reply(400, { error: "Bad request." });
    const done = await settle(list.map((item) => details(item.media, item.id, today)));
    return reply(200, { details: done, failed: list.length - done.length });
  } catch (error) {
    telemetry.log("error", (error as Error).message, { event: "tmdb", outcome: "failed" });
    if (error instanceof TmdbError && error.status === 401) return reply(502, { error: "TMDB refused the key. Check TMDB_API_KEY." });
    return reply(502, { error: "TMDB did not answer. Try again in a moment." });
  }
}));
