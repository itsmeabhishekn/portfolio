// TMDB responses turned into the watch log's own shape. No I/O, so it can be tested.
import type { Media, NewFilm, RelatedTitle, Relation, Service, Title, TitleDetails } from "@watch/lib/types";

// deno-lint-ignore no-explicit-any
type Raw = any;

/** Series genres that films spell differently, as film genre ids. */
const TV_GENRES: Record<number, number[]> = {
  10759: [28, 12], // Action & Adventure
  10765: [878, 14], // Sci-Fi & Fantasy
  10768: [10752], // War & Politics
  10762: [10751], // Kids
};
/** The country that streaming services and dates are for. */
export const REGION = "IN";
/** TMDB's release type for streaming and download. */
const DIGITAL = 4;
const OVERVIEW_LENGTH = 240;
const PER_RELATION: Record<Relation, number> = { series: 12, director: 8, similar: 14, cast: 8 };

function shorten(text: string): string {
  if (text.length <= OVERVIEW_LENGTH) return text;
  const cut = text.slice(0, OVERVIEW_LENGTH);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

/** Null for anything that is not a usable film or series (people, adult titles, nameless rows). */
export function toTitle(raw: Raw, fallback?: Media): Title | null {
  const media = raw?.media_type ?? fallback;
  const name = raw?.title ?? raw?.name;
  if ((media !== "movie" && media !== "tv") || !Number.isInteger(raw.id) || !name || raw.adult) return null;
  const genres: number[] = raw.genre_ids ?? (raw.genres ?? []).map((g: Raw) => g.id);
  return {
    media,
    id: raw.id,
    title: name,
    released: raw.release_date || raw.first_air_date || "",
    poster: raw.poster_path ?? null,
    backdrop: raw.backdrop_path ?? null,
    genres: [...new Set(genres.flatMap((id) => TV_GENRES[id] ?? [id]))],
    lang: raw.original_language ?? "",
    score: raw.vote_average ?? 0,
    votes: raw.vote_count ?? 0,
    overview: shorten(raw.overview ?? ""),
  };
}

export function toTitles(rows: Raw[] | undefined, fallback?: Media): Title[] {
  return (rows ?? []).flatMap((row) => toTitle(row, fallback) ?? []);
}

/** A details response, with the runtime and how many seasons are already out. */
export function toDetailedTitle(raw: Raw, media: Media, today: string): Title | null {
  const title = toTitle(raw, media);
  if (!title) return null;
  if (media === "movie") return { ...title, runtime: raw.runtime || null };
  const out = (raw.seasons ?? []).filter((s: Raw) => s.season_number > 0 && s.air_date && s.air_date <= today);
  return { ...title, seasons: Math.max(0, ...out.map((s: Raw) => s.season_number)) };
}

/** The people worth following from a title: its director, and its lead. */
export function keyPeople(raw: Raw): { director: number | null; lead: number | null } {
  const director = (raw.credits?.crew ?? []).find((c: Raw) => c.job === "Director");
  return { director: director?.id ?? null, lead: raw.credits?.cast?.[0]?.id ?? null };
}

/** Where it streams in India, by subscription or free. Variants of a service count once: "Netflix basic with Ads" is Netflix. */
export function toServices(raw: Raw): Service[] {
  const here = raw["watch/providers"]?.results?.[REGION] ?? {};
  const found = new Map<string, Service>();
  for (const p of [...(here.flatrate ?? []), ...(here.free ?? []), ...(here.ads ?? [])]) {
    const name = String(p.provider_name ?? "").replace(/\s+(basic|standard)?\s*with ads$/i, "").replace(/\s+(amazon|apple tv) channel$/i, "").trim();
    if (name && !found.has(name)) found.set(name, { name, logo: p.logo_path ?? null });
  }
  return [...found.values()];
}

/** A details response as a new film, or null when it cannot be streamed. */
export function toNewFilm(raw: Raw, today: string): NewFilm | null {
  const title = toTitle(raw, "movie");
  const services = toServices(raw);
  if (!title || services.length === 0) return null;
  const releases: Raw[] = (raw.release_dates?.results ?? []).find((r: Raw) => r.iso_3166_1 === REGION)?.release_dates ?? [];
  const days = releases.filter((r) => r.type === DIGITAL).map((r) => String(r.release_date).slice(0, 10)).filter((d) => d <= today);
  return { title: { ...title, runtime: raw.runtime || null }, since: days.sort()[0] ?? null, services };
}

/** Names for the details view, and the best YouTube trailer. */
export function toExtras(raw: Raw): Pick<TitleDetails, "trailer" | "director" | "cast" | "services"> {
  const videos: Raw[] = (raw.videos?.results ?? []).filter((v: Raw) => v.site === "YouTube" && /^[\w-]{6,20}$/.test(v.key));
  const worth = (v: Raw) => (v.type === "Trailer" ? 4 : v.type === "Teaser" ? 2 : 0) + (v.official ? 1 : 0);
  const best = videos.filter((v) => worth(v) >= 2).sort((a, b) => worth(b) - worth(a))[0];
  const director = (raw.credits?.crew ?? []).find((c: Raw) => c.job === "Director") ?? raw.created_by?.[0];
  return {
    trailer: best?.key ?? null,
    director: director?.name ?? null,
    cast: (raw.credits?.cast ?? []).slice(0, 5).map((c: Raw) => c.name),
    services: toServices(raw),
  };
}

/** Joins the lists in order of strength, keeping each title once and never the title itself. */
export function mergeRelated(self: Title, lists: { relation: Relation; titles: Title[] }[], today: string): RelatedTitle[] {
  const taken = new Set([`${self.media}:${self.id}`]);
  const related: RelatedTitle[] = [];
  for (const { relation, titles } of lists) {
    let left = PER_RELATION[relation];
    for (const title of titles) {
      const key = `${title.media}:${title.id}`;
      if (left === 0) break;
      if (taken.has(key) || !title.released || title.released > today) continue;
      taken.add(key);
      related.push({ relation, title });
      left--;
    }
  }
  return related;
}
