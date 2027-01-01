import type { BrowseQuery, Entry, Rating, RelatedTitle, Relation, Title, Viewing } from "@watch/lib/types";

/*
 * Everything the watch log decides, as pure functions over the entries:
 * what to ask about, what to recommend, and what is due for a rewatch.
 * Imports types only, so `node --test` can run it as it is.
 */

export const titleKey = (t: { media: string; id: number }) => `${t.media}:${t.id}`;
export const entryKey = (e: { media: string; tmdb_id: number }) => `${e.media}:${e.tmdb_id}`;

/** The same film can be on TMDB twice. Same name, language and year: the same film. Remakes differ in language or year. */
const sameKey = (t: Title) => `${t.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()}|${t.lang}|${t.released.slice(0, 4)}`;

/** Leaves out copies of answered titles, and all but the best known copy in the pool. */
function withoutCopies(items: Iterable<[string, PoolItem]>, entries: Entry[]): [string, PoolItem][] {
  const answered = new Map(entries.map((e) => [sameKey(e.meta), entryKey(e)]));
  const best = new Map<string, [string, PoolItem]>();
  for (const [key, item] of items) {
    const same = sameKey(item.title);
    if (answered.has(same) && answered.get(same) !== key) continue;
    const other = best.get(same);
    if (!other || item.title.votes > other[1].title.votes) best.set(same, [key, item]);
  }
  return [...best.values()];
}

/* ---------- Dates (YYYY-MM-DD) ---------- */

export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

const yearsBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / (365.25 * 86_400_000);

/** When the app stopped guessing dates. */
const GUESSED_UNTIL = Date.parse("2027-01-01T07:39:09Z");

/**
 * The app used to fill in a date when none was given: six months after the release, or ten years before the answer.
 * Nobody chose those, so they are dropped. A viewing with a memory score was edited by hand and stays.
 */
export function withoutGuess(entry: Entry): Entry {
  const [only] = entry.viewings;
  if (entry.viewings.length !== 1 || !only.on || !only.about || only.memory || Date.parse(entry.meta_at) > GUESSED_UNTIL) return entry;
  // The details are fetched right after an answer, so their date is the day of the answer, give or take a time zone.
  const near = (day: string) => Math.abs(Date.parse(only.on) - Date.parse(day)) <= 86_400_000;
  const guessed = (entry.meta.released && only.on === addMonths(entry.meta.released, 6)) || near(addMonths(entry.meta_at.slice(0, 10), -120));
  return guessed ? { ...entry, viewings: [] } : entry;
}

export const lastViewing = (entry: Entry): Viewing | null =>
  entry.viewings.reduce<Viewing | null>((last, v) => (!last || v.on >= last.on ? v : last), null);

/* ---------- Pool: titles worth asking about or recommending ---------- */

export type Link = { from: string; relation: Relation };
export type PoolItem = { title: Title; links: Link[] };
export type Pool = ReadonlyMap<string, PoolItem>;

export function addToPool(pool: Pool, titles: Title[], related: { from: string; items: RelatedTitle[] }[] = []): Pool {
  const next = new Map(pool);
  const put = (title: Title, link?: Link) => {
    const key = titleKey(title);
    const old = next.get(key);
    const links = old?.links ?? [];
    const known = link && links.some((l) => l.from === link.from);
    next.set(key, { title: old?.title ?? title, links: link && !known ? [...links, link] : links });
  };
  for (const title of titles) put(title);
  for (const { from, items } of related) for (const { relation, title } of items) put(title, { from, relation });
  return next;
}

/** Titles joined by a kind of link, however many steps apart: everything by one director, or in one series. Gives each its group. */
function families(pool: Pool, relation: "director" | "series"): Map<string, string> {
  const parent = new Map<string, string>();
  const top = (key: string): string => {
    let at = key;
    while (parent.has(at) && parent.get(at) !== at) at = parent.get(at)!;
    parent.set(key, at);
    return at;
  };
  for (const [key, { links }] of pool) {
    for (const link of links) {
      if (link.relation !== relation) continue;
      const a = top(key);
      const b = top(link.from);
      if (a !== b) parent.set(a, b);
    }
  }
  return new Map([...parent.keys()].map((key) => [key, `${relation} ${top(key)}`]));
}

/** 0 to 1, always the same for the same text. */
function chance(text: string): number {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/* ---------- The favourite kind ---------- */

const CRIME = 80;
const THRILLER = 53;
const COMEDY = 35;

/** Crime thrillers. TMDB has no thriller genre for series, so there it is crime without comedy. */
export const isCrimeThriller = (t: Title) =>
  t.genres.includes(CRIME) && (t.media === "tv" ? !t.genres.includes(COMEDY) : t.genres.includes(THRILLER));

/** Added to the score of a favourite: ahead of an equal title, not of a much better one. */
const FAVOURITE_BONUS = 0.4;

/* ---------- Taste ---------- */

const RATING_WEIGHT: Record<Rating, number> = { loved: 1, liked: 0.5, okay: 0, disliked: -0.8 };

/** Passed over with Skip: it says nothing about the title, except not to ask again. */
export const wasSkipped = (entry: Entry) => entry.state === "unseen" && entry.muted;

export const enjoyed = (entry: Entry) => entry.rating === "loved" || entry.rating === "liked";
const LINK_WEIGHT: Record<Relation, number> = { series: 1, director: 0.7, similar: 0.6, cast: 0.4 };

export type Taste = {
  genres: Map<number, number>;
  langs: Map<string, number>;
  /** Share of asked titles in a language that were seen, 0 to 1. */
  langSeen: Map<string, number>;
  /** The same for genres. */
  genreSeen: Map<number, number>;
  seen: Map<string, Entry>;
};

/** Average rating per feature, pulled towards 0 until there are a few titles behind it. */
export function buildTaste(entries: Entry[]): Taste {
  const genres = new Map<number, [number, number]>();
  const langs = new Map<string, [number, number]>();
  const asked = new Map<string, [number, number]>();
  const askedGenres = new Map<number, [number, number]>();
  const seen = new Map<string, Entry>();
  const add = <K,>(map: Map<K, [number, number]>, key: K, value: number) => {
    const [sum, n] = map.get(key) ?? [0, 0];
    map.set(key, [sum + value, n + 1]);
  };
  for (const entry of entries) {
    if (!wasSkipped(entry)) {
      add(asked, entry.meta.lang, entry.state === "seen" ? 1 : 0);
      for (const genre of entry.meta.genres) add(askedGenres, genre, entry.state === "seen" ? 1 : 0);
    }
    if (entry.state !== "seen" || !entry.rating) continue;
    seen.set(entryKey(entry), entry);
    add(langs, entry.meta.lang, RATING_WEIGHT[entry.rating]);
    for (const genre of entry.meta.genres) add(genres, genre, RATING_WEIGHT[entry.rating]);
  }
  const settle = <K,>(map: Map<K, [number, number]>) => new Map([...map].map(([k, [sum, n]]) => [k, sum / (n + 2)] as const));
  const share = <K,>(map: Map<K, [number, number]>) => new Map([...map].map(([k, [sum, n]]) => [k, (sum + 1) / (n + 2)] as const));
  return {
    genres: settle(genres),
    langs: settle(langs),
    langSeen: share(asked),
    genreSeen: share(askedGenres),
    seen,
  };
}

/** TMDB's average, pulled to 6.3 when few people voted. 0 to 1. */
const quality = (t: Title) => (t.score * t.votes + 6.3 * 150) / (t.votes + 150) / 10;

function genreFit(title: Title, taste: Taste): number {
  if (title.genres.length === 0) return 0;
  return title.genres.reduce((sum, g) => sum + (taste.genres.get(g) ?? 0), 0) / title.genres.length;
}

export type Pick = { title: Title; score: number; reason: string };

function bestLink(item: PoolItem, taste: Taste) {
  let best: { entry: Entry; relation: Relation; weight: number } | null = null;
  let total = 0;
  for (const link of item.links) {
    const entry = taste.seen.get(link.from);
    if (!entry?.rating) continue;
    const weight = RATING_WEIGHT[entry.rating] * LINK_WEIGHT[link.relation];
    total += weight;
    if (weight > (best?.weight ?? 0)) best = { entry, relation: link.relation, weight };
  }
  // Many links help, with less and less effect.
  return { best, total: Math.tanh(total) };
}

function whyPicked(item: PoolItem, taste: Taste, genreNames: Record<number, string>): string {
  const { best } = bestLink(item, taste);
  if (best) {
    const name = best.entry.meta.title;
    const verb = best.entry.rating === "loved" ? "loved" : "liked";
    if (best.relation === "series") return `Same series as ${name}`;
    if (best.relation === "director") return `Same director as ${name}, which you ${verb}`;
    if (best.relation === "cast") return `Same lead as ${name}, which you ${verb}`;
    return `Because you ${verb} ${name}`;
  }
  if (isCrimeThriller(item.title)) return "A crime thriller, your favourite kind";
  const top = item.title.genres
    .filter((g) => genreNames[g] && (taste.genres.get(g) ?? 0) > 0.1)
    .sort((a, b) => taste.genres.get(b)! - taste.genres.get(a)!)[0];
  return top ? `You tend to like ${genreNames[top].toLowerCase()}` : "Well rated and widely seen";
}

/** Titles not seen yet, best first. Titles already on the want list are left to that list. */
function rank(pool: Pool, entries: Entry[], taste: Taste): { item: PoolItem; score: number }[] {
  const byKey = new Map(entries.map((e) => [entryKey(e), e]));
  // Titles answered "not seen" stay candidates even when this visit's pool lacks them.
  const items = new Map(pool);
  for (const e of entries) {
    if (e.state === "unseen" && !items.has(entryKey(e))) items.set(entryKey(e), { title: e.meta, links: [] });
  }
  return withoutCopies(items, entries)
    .flatMap(([key, item]) => {
      const state = byKey.get(key)?.state;
      if (state && state !== "unseen") return [];
      const score =
        2 * bestLink(item, taste).total +
        1.5 * genreFit(item.title, taste) +
        0.6 * (taste.langs.get(item.title.lang) ?? 0) +
        2.5 * (quality(item.title) - 0.63) +
        (isCrimeThriller(item.title) ? FAVOURITE_BONUS : 0);
      return [{ item, score }];
    })
    .sort((a, b) => b.score - a.score);
}

/** Lets through two titles by a director and one of a series, for one row of films. */
function atMost({ directors, series: seriesOf }: Record<"directors" | "series", Map<string, string>>): (key: string) => boolean {
  const used = new Map<string, number>();
  return (key) => {
    const director = directors.get(key);
    const series = seriesOf.get(key);
    if ((director && (used.get(director) ?? 0) >= 2) || (series && used.has(series))) return false;
    for (const group of [director, series]) if (group) used.set(group, (used.get(group) ?? 0) + 1);
    return true;
  };
}

export function recommend(pool: Pool, entries: Entry[], genreNames: Record<number, string>, limit: number): Pick[] {
  const taste = buildTaste(entries);
  const scored = rank(pool, entries, taste);
  const fits = atMost({ directors: families(pool, "director"), series: families(pool, "series") });
  // At most 2 per seed, so one loved film does not fill the page.
  const perSeed = new Map<string, number>();
  const picks: Pick[] = [];
  for (const { item, score } of scored) {
    if (picks.length === limit) break;
    const best = bestLink(item, taste).best;
    const seed = best ? entryKey(best.entry) : "";
    if (seed && (perSeed.get(seed) ?? 0) >= 2) continue;
    if (!fits(titleKey(item.title))) continue;
    perSeed.set(seed, (perSeed.get(seed) ?? 0) + 1);
    picks.push({ title: item.title, score, reason: whyPicked(item, taste, genreNames) });
  }
  return picks;
}

export type PickRow = { id: string; heading: string; picks: Pick[] };

const TOP_PICKS = 10;
const ROW_MIN = 5;
const ROW_MAX = 18;

/** The For you page: the top picks, crime thrillers, then rows by favourite, kind, genre and language. A title appears once. */
export function buildRows(
  pool: Pool,
  entries: Entry[],
  genreNames: Record<number, string>,
  languageName: (code: string) => string,
  today: string,
  seed = "",
): PickRow[] {
  const taste = buildTaste(entries);
  const top = recommend(pool, entries, genreNames, TOP_PICKS);
  const rows: PickRow[] = top.length ? [{ id: "top", heading: "Top picks for you", picks: top }] : [];
  const used = new Set(top.map((p) => titleKey(p.title)));
  const ranked = rank(pool, entries, taste);
  const groups = { directors: families(pool, "director"), series: families(pool, "series") };

  const add = (id: string, heading: string, fits: (item: PoolItem) => boolean, min = ROW_MIN) => {
    const mixed = atMost(groups);
    const found = ranked.filter(({ item }) => !used.has(titleKey(item.title)) && fits(item) && mixed(titleKey(item.title))).slice(0, ROW_MAX);
    if (found.length < min) return false;
    for (const { item } of found) used.add(titleKey(item.title));
    rows.push({
      id,
      heading,
      picks: found.map(({ item, score }) => ({ title: item.title, score, reason: whyPicked(item, taste, genreNames) })),
    });
    return true;
  };
  /** Tries each option until `count` of them made a row. */
  const addSome = <T,>(count: number, options: T[], attempt: (option: T) => boolean) => {
    let left = count;
    for (const option of options) if (left > 0 && attempt(option)) left--;
  };

  add("crime", "Crime thrillers", (item) => isCrimeThriller(item.title), 2);
  const favourites = [...taste.seen.values()].filter(enjoyed).sort(
    (a, b) => Number(b.rating === "loved") - Number(a.rating === "loved") || chance(`${seed}|${entryKey(a)}`) - chance(`${seed}|${entryKey(b)}`),
  );
  const because = (e: Entry) =>
    add(`seed:${entryKey(e)}`, `Because you ${e.rating} ${e.meta.title}`, (item) => item.links.some((l) => l.from === entryKey(e)));
  addSome(2, favourites, because);
  add("new", "New this year", (item) => item.title.released > addMonths(today, -12));
  add("tv", "Series to start", (item) => item.title.media === "tv");
  // Other genres on each visit, out of those you like.
  const genres = [...taste.genres]
    .filter(([id, liking]) => liking > 0.1 && genreNames[id])
    .sort(([a], [b]) => chance(`${seed}|${a}`) - chance(`${seed}|${b}`));
  addSome(3, genres, ([id]) => add(`genre:${id}`, `More ${genreNames[id].toLowerCase()}`, (item) => item.title.genres.includes(id)));
  const langs = [...taste.langs].filter(([, liking]) => liking > 0.1).sort((a, b) => b[1] - a[1]);
  addSome(2, langs, ([code]) => add(`lang:${code}`, `In ${languageName(code)}`, (item) => item.title.lang === code));
  addSome(2, favourites, because);
  add("popular", "Widely seen", () => true);
  return rows;
}

/** Films for the slideshow: the best of each row in turn, so the slides differ in kind. */
export function slideshow(rows: PickRow[], count: number): Pick[] {
  const queues = rows.map((row) => row.picks.filter((p) => p.title.backdrop));
  const longest = Math.max(0, ...queues.map((q) => q.length));
  const slides: Pick[] = [];
  for (let i = 0; i < longest; i++) for (const queue of queues) if (queue[i]) slides.push(queue[i]);
  return slides.slice(0, count);
}

/* ---------- "Have you seen this?" ---------- */

/** How much a tie to a seen title says about having seen this one. */
const SEEN_TOGETHER: Record<Relation, number> = { ...LINK_WEIGHT, series: 1.3 };
/** Cards before the same director, or the same series, may come up again. */
const DIRECTOR_REST = 10;
const SERIES_REST = 5;
const SHORTLIST = 250;

type Candidate = {
  title: Title;
  score: number;
  reason: string;
  seed: string;
  director?: string;
  series?: string;
};

/**
 * What to ask next: famous titles in the languages and genres that get a "seen", and titles tied to seen ones.
 * A tie counts for less with each "not seen" to it, so a director or a series is soon left alone.
 * `recent` are the titles answered in this visit, oldest first: what was just asked about has to wait.
 * `seed` changes the order of the genres, which take turns.
 */
export function nextQuestions(pool: Pool, entries: Entry[], limit: number, recent: readonly string[] = [], seed = ""): Pick[] {
  const taste = buildTaste(entries);
  const byKey = new Map(entries.map((e) => [entryKey(e), e]));
  const directors = families(pool, "director");
  const seriesOf = families(pool, "series");

  // What the answers so far say about each director, series, and group of similar titles.
  const tally = new Map<string, { yes: number; no: number }>();
  const groupOf = (key: string, { from, relation }: Link) =>
    relation === "director" ? directors.get(key)! : relation === "series" ? seriesOf.get(key)! : `${relation} ${from}`;
  const count = (group: string, entry: Entry) => {
    const t = tally.get(group) ?? { yes: 0, no: 0 };
    if (entry.state === "seen") t.yes++;
    else t.no += wasSkipped(entry) ? 0.5 : 1;
    tally.set(group, t);
  };
  for (const [key, entry] of byKey) {
    const groups = new Set([directors.get(key), seriesOf.get(key), ...(pool.get(key)?.links ?? []).map((l) => groupOf(key, l))]);
    for (const group of groups) if (group) count(group, entry);
  }
  const trust = (group: string) => {
    const { yes, no } = tally.get(group) ?? { yes: 0, no: 0 };
    return (yes + 1) / (yes + 1 + 2 * no);
  };
  /** More "not seen" than seen: the others go first. */
  const tired = (group: string | undefined) => {
    const { yes, no } = (group && tally.get(group)) || { yes: 0, no: 0 };
    return Math.min(1, 0.3 * Math.max(0, no - yes));
  };

  const describe = (key: string, item: PoolItem): Candidate => {
    let tie = 0;
    let from: { entry: Entry; relation: Relation } | null = null;
    for (const link of item.links) {
      const entry = taste.seen.get(link.from);
      if (!entry) continue;
      const weight = SEEN_TOGETHER[link.relation] * trust(groupOf(key, link));
      if (weight > tie) {
        tie = weight;
        from = { entry, relation: link.relation };
      }
    }
    const { title } = item;
    const fame = Math.log10(title.votes + 1) / 4.5;
    const genres = title.genres.length ? title.genres.reduce((sum, g) => sum + (taste.genreSeen.get(g) ?? 0.5), 0) / title.genres.length : 0.5;
    const name = from?.entry.meta.title;
    const reason = !from
      ? "Widely seen"
      : from.relation === "series"
        ? `Same series as ${name}`
        : from.relation === "director"
          ? `Same director as ${name}`
          : from.relation === "cast"
            ? `Same lead as ${name}`
            : `People who saw ${name} often saw this`;
    return {
      title,
      score: tie + fame + 1.5 * (taste.langSeen.get(title.lang) ?? 0.5) + genres + 0.3 * chance(`${seed}|${key}`) - tired(directors.get(key)) - tired(seriesOf.get(key)),
      reason,
      seed: from ? entryKey(from.entry) : "",
      director: directors.get(key),
      series: seriesOf.get(key),
    };
  };

  const open = withoutCopies(pool, entries).flatMap(([key, item]) => (byKey.has(key) ? [] : [describe(key, item)]));
  // Only the likeliest are compared card by card: enough for variety, and quick on a phone.
  const left = new Set(open.sort((a, b) => b.score - a.score).slice(0, SHORTLIST));
  const shown = recent.slice(-DIRECTOR_REST).flatMap((key) => {
    const item = pool.get(key);
    return item ? [describe(key, item)] : [];
  });
  const genres = [...new Set([...left].flatMap((c) => c.title.genres))];

  const picks: Pick[] = [];
  while (picks.length < limit && left.size > 0) {
    // Every genre gets its turn, in an order that is new for each round and each visit.
    const turn = recent.length + picks.length;
    const round = Math.floor(turn / Math.max(1, genres.length));
    const wanted = genres.toSorted((a, b) => chance(`${seed}|${round}|${a}`) - chance(`${seed}|${round}|${b}`))[turn % Math.max(1, genres.length)];
    const lately = shown.toReversed();
    let best: Candidate | null = null;
    let bestScore = -Infinity;
    for (const c of left) {
      let score = c.score + (c.title.genres.includes(wanted) ? 0.6 : 0);
      for (const [ago, s] of lately.entries()) {
        if (ago >= DIRECTOR_REST) break;
        if (c.director && c.director === s.director) score -= 2;
        if (c.series && c.series === s.series && ago < SERIES_REST) score -= 2;
        if (c.seed && c.seed === s.seed) score -= 0.35;
        // Not the same kind of film twice in a row.
        if (ago < 2 && c.title.genres.length) score -= (0.4 * c.title.genres.filter((g) => s.title.genres.includes(g)).length) / c.title.genres.length;
      }
      if (score > bestScore) {
        best = c;
        bestScore = score;
      }
    }
    left.delete(best!);
    shown.push(best!);
    picks.push({ title: best!.title, score: bestScore, reason: best!.reason });
  }
  return picks;
}

/** TMDB's ids: action, comedy, horror, romance, science fiction, animation, mystery, adventure, war, family, history, fantasy, music, western. */
const GENRES = [28, 35, 27, 10749, 878, 16, 9648, 12, 10752, 10751, 36, 14, 10402, 37];

const LANGS = ["en", "hi", "ml", "ta", "te", "ko", "ja", "es", "kn", "fr", "bn", "mr", "it", "de", "zh", "tr"];

/**
 * What to fetch when questions run low. Starts broad, then leans towards the
 * languages that get a "seen", while still trying the others now and then.
 */
export function nextBrowse(entries: Entry[], round: number, today: string): BrowseQuery[] {
  if (round === 0 && entries.length === 0) {
    return [
      ...LANGS.slice(0, 7).map((lang) => ({ media: "movie" as const, lang, page: 1 })),
      ...["en", "hi", "ko"].map((lang) => ({ media: "tv" as const, lang, page: 1 })),
    ];
  }
  const { langSeen } = buildTaste(entries);
  const ranked = LANGS.map((lang, i) => ({ lang, rate: (langSeen.get(lang) ?? 0.3) - i * 0.001 }))
    .sort((a, b) => b.rate - a.rate)
    .map((r) => r.lang);
  // Skip pages that past answers have used up: 20 titles a page.
  const asked = (lang: string) => entries.filter((e) => e.meta.lang === lang).length;
  const page = (lang: string) => 1 + round + Math.floor(asked(lang) / 40);
  const wild = ranked[3 + (round % (ranked.length - 3))];
  return [
    ...ranked.slice(0, 3).flatMap((lang) => [
      { media: "movie" as const, lang, page: page(lang) },
      { media: "tv" as const, lang, page: page(lang) },
    ]),
    // Recent releases, so new films get asked about too.
    { media: "movie" as const, lang: ranked[round % 2], page: 1 + Math.floor(round / 2), since: addMonths(today, -12) },
    // One more genre each time, starting elsewhere as the answers add up.
    { media: "movie" as const, lang: ranked[round % 3], page: 1 + Math.floor(round / GENRES.length), genres: [GENRES[(entries.length + round) % GENRES.length]] },
    { media: "movie" as const, lang: wild, page: 1 },
    // Crime thrillers, in each of the top languages in turn.
    { media: "movie" as const, lang: ranked[round % 3], page: 1 + Math.floor(round / 3), genres: [CRIME, THRILLER] },
  ];
}

/** Seen titles whose related titles to load: favourites first, different ones each visit. */
export function pickSeeds(entries: Entry[], loaded: ReadonlySet<string>, count: number, random: () => number): Entry[] {
  return entries
    .filter((e) => e.state === "seen" && enjoyed(e) && !loaded.has(entryKey(e)))
    .map((entry) => ({ entry, rank: random() * (entry.rating === "loved" ? 2 : 1) }))
    .sort((a, b) => b.rank - a.rank)
    .slice(0, count)
    .map((r) => r.entry);
}

/* ---------- Coming back to things ---------- */

/** Years before a rewatch is suggested. Okay and disliked titles never come back. */
export const REWATCH_YEARS = { loved: 2, liked: 4 } as const;

/** Hardly remembered comes back in half the time; every scene still in mind, in half as much again. */
function rewatchMonths(rating: keyof typeof REWATCH_YEARS, memory: number): number {
  const pace = memory <= 2 ? 0.5 : memory === 5 ? 1.5 : 1;
  return REWATCH_YEARS[rating] * 12 * pace;
}

export type Rewatch = { entry: Entry; years: number };

/** Only titles with both a date and a memory score. The app no longer asks for a score, so these are the ones that have it. */
export function canRewatch(entry: Entry): boolean {
  const last = lastViewing(entry);
  return enjoyed(entry) && Boolean(last?.on && last.memory);
}

/** Titles due for another watch, the most overdue favourites first. */
export function dueRewatches(entries: Entry[], today: string): Rewatch[] {
  return entries
    .flatMap((entry) => {
      if (entry.state !== "seen" || entry.muted || !entry.rating || entry.rating === "okay" || entry.rating === "disliked") return [];
      if (entry.snoozed_until && entry.snoozed_until > today) return [];
      // A series left halfway is not a rewatch.
      if (hasNewSeason(entry)) return [];
      const last = lastViewing(entry);
      if (!last?.on || !last.memory) return [];
      const wait = rewatchMonths(entry.rating, last.memory);
      if (addMonths(last.on, wait) > today) return [];
      const years = yearsBetween(last.on, today);
      return [{ entry, years, rank: Math.min((years * 12) / wait, 4) + chance(`${entryKey(entry)}|${today}`) }];
    })
    .sort((a, b) => b.rank - a.rank)
    .map(({ entry, years }) => ({ entry, years }));
}

export function hasNewSeason(entry: Entry): boolean {
  return entry.media === "tv" && entry.seasons_seen !== null && (entry.meta.seasons ?? 0) > entry.seasons_seen;
}

export function newSeasons(entries: Entry[], today: string): Entry[] {
  return entries.filter(
    (e) =>
      e.state === "seen" && !e.muted && e.rating !== "disliked" && hasNewSeason(e) &&
      !(e.snoozed_until && e.snoozed_until > today),
  );
}

/** Entries whose TMDB data is old: series often, for new seasons; films rarely. */
export function staleEntries(entries: Entry[], now: number, count: number): Entry[] {
  const age = (e: Entry) => (now - Date.parse(e.meta_at)) / 86_400_000;
  return entries
    // Titles stored without wide artwork are fetched again once.
    .filter((e) => e.meta.backdrop === undefined || age(e) > (e.media === "tv" && e.state === "seen" ? 14 : 120))
    .sort((a, b) => a.meta_at.localeCompare(b.meta_at))
    .slice(0, count);
}

/* ---------- Is it worth a watch? ---------- */

export type Reason = { text: string; good: boolean };

const SEEN_ENOUGH = 3;
const DRAMA = 18;

/** What your own ratings, and everyone's, say about a title: the best point for it, then the worst against. */
export function reasonsFor(title: Title, entries: Entry[], genreNames: Record<number, string>): Reason[] {
  const seen = entries.filter((e) => e.state === "seen" && entryKey(e) !== titleKey(title));
  // Most films are dramas, so that says little when there is another genre.
  const telling = title.genres.filter((id) => id !== DRAMA);
  const genres = (telling.length ? telling : title.genres).flatMap((id) => {
    const same = seen.filter((e) => e.meta.genres.includes(id));
    const liked = same.filter(enjoyed).length;
    const disliked = same.filter((e) => e.rating === "disliked").length;
    return genreNames[id] && same.length >= SEEN_ENOUGH ? [{ name: genreNames[id], liked, count: same.length, share: liked / same.length, against: disliked / same.length }] : [];
  });
  genres.sort((a, b) => b.share - a.share || b.count - a.count);
  const reasons: Reason[] = [];
  const best = genres[0];
  if (best && best.share >= 0.7) reasons.push({ good: true, text: `${best.name}: you liked ${best.liked === best.count ? "all" : `${best.liked} of the`} ${best.count} you’ve seen` });
  // Okay counts neither for nor against.
  const worst = genres.toSorted((a, b) => b.against - a.against)[0];
  if (worst && worst.against >= 0.6) reasons.push({ good: false, text: `${worst.name}: you liked ${worst.liked === 0 ? "none" : `only ${worst.liked}`} of the ${worst.count} you’ve seen` });
  if (title.votes >= 200 && title.score < 5.5) reasons.push({ good: false, text: "Low rating from a lot of people" });
  return reasons;
}
