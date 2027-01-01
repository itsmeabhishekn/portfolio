export type Media = "movie" | "tv";
export type Rating = "loved" | "liked" | "okay" | "disliked";
export type EntryState = "seen" | "want" | "unseen" | "skip";

/** What the app keeps about a title. Built by the watch-titles function. */
export type Title = {
  media: Media;
  id: number;
  title: string;
  /** First release, YYYY-MM-DD, or "" when TMDB has none. */
  released: string;
  poster: string | null;
  /** Wide artwork. Missing on titles stored before it was collected. */
  backdrop?: string | null;
  /** TMDB movie genre ids; series genres are mapped onto these. */
  genres: number[];
  /** ISO 639-1 original language. */
  lang: string;
  /** TMDB average, 0 to 10, and how many votes it rests on. */
  score: number;
  votes: number;
  overview: string;
  /** Only on titles whose details were loaded. */
  runtime?: number | null;
  /** Series: seasons already out. */
  seasons?: number;
};

/** How a related title is tied to the one it came from, strongest first. */
export type Relation = "series" | "director" | "similar" | "cast";
export type RelatedTitle = { relation: Relation; title: Title };
export type TitleDetails = {
  title: Title;
  related: RelatedTitle[];
  /** YouTube video id. */
  trailer: string | null;
  director: string | null;
  cast: string[];
  /** Subscription and free services that have it in India. Missing when it was not asked for. */
  services?: Service[];
};

/** A streaming service. `logo` is a TMDB image path. */
export type Service = { name: string; logo: string | null };
/** A recent film that can be streamed. `since` is the day it came to streaming, when TMDB knows it. */
export type NewFilm = { title: Title; since: string | null; services: Service[] };

/** One TMDB discover call: the best-known titles, or with `minVotes` the best rated ones that have that many votes. */
export type BrowseQuery = { media: Media; lang?: string; page: number; since?: string; genres?: number[]; minVotes?: number };

/** `on`: the day, or "" when only the memory score was given.
 * `memory`: how well it is remembered, 1 (barely) to 5 (every scene). Only on older answers: it is no longer asked. */
export type Viewing = { on: string; about: boolean; memory?: number };

export type Entry = {
  media: Media;
  tmdb_id: number;
  state: EntryState;
  rating: Rating | null;
  viewings: Viewing[];
  seasons_seen: number | null;
  snoozed_until: string | null;
  /** Seen: no rewatches or new seasons. Not seen: the question was skipped. */
  muted: boolean;
  picked_at: string | null;
  meta: Title;
  meta_at: string;
};

export const ENTRY_COLUMNS =
  "media, tmdb_id, state, rating, viewings, seasons_seen, snoozed_until, muted, picked_at, meta, meta_at";
