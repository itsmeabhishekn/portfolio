/**
 * Where a source's stories usually belong. "field" and "ai" feed the
 * candidate list for your field; "general" (big tech, games) only competes
 * for Talk of the day.
 */
export type FeedKind = "field" | "ai" | "general";

/** One story as a source gives it, before ranking. */
export type Article = {
  title: string;
  url: string;
  /** Short source name shown on the card, e.g. "Hacker News" or "InfoQ". */
  source: string;
  kind: FeedKind;
  /** ISO time, or null when the source gives none. */
  publishedAt: string | null;
  /** Plain-text excerpt from the source, trimmed. May be empty. */
  excerpt: string;
  /** A release note from a project's GitHub releases. */
  isRelease?: boolean;
  /** Hacker News only. */
  points?: number;
  comments?: number;
  commentsUrl?: string;
};

export type Tag =
  | "Release"
  | "AI"
  | "Security"
  | "Career"
  | "Industry"
  | "Engineering"
  | "Gaming"
  | "Crypto"
  | "Gadgets";
export const TAGS: readonly Tag[] = ["Release", "AI", "Security", "Career", "Industry", "Engineering", "Gaming", "Crypto", "Gadgets"];

/** Your field (backend and cloud), AI, or Talk of the day. */
export type Section = "field" | "ai" | "talk";

export type Ranked = Article & {
  score: number;
  /** Topics that matched, best first. Used to pick a tag when the AI gives none. */
  topics: string[];
  /** Topics matched in the title itself. */
  titleTopics: string[];
};

/** A story with how widely it was covered, for Talk of the day. */
export type BigStory = Ranked & {
  /** Distinct outlets that ran the story. */
  outlets: string[];
};

export type Term = { term: string; explanation: string };

/** A story as it is saved and shown. */
export type DigestItem = Ranked & {
  section: Section;
  summary: string;
  /** For Talk of the day: why people are talking about it. */
  whyItMatters: string;
  interviewAngle: string;
  tag: Tag;
  terms: Term[];
};

/** A story left out, and why. Saved so the judging can be checked. */
export type Rejected = { title: string; source: string; url: string; verdict: string; reason: string };

export type ModelEntry = {
  id: string;
  name: string;
  maker: string;
  /** ISO time the model was listed. */
  created: string;
  context: number | null;
  /** US dollars per million tokens. */
  priceIn: number | null;
  priceOut: number | null;
  openWeight: boolean;
  modality: string;
  /** Artificial Analysis Intelligence Index, via OpenRouter. */
  intelligence: number | null;
  codingAgent: number | null;
  /** Rank by intelligence among every model that has a score (1 = best). */
  rank: number | null;
  /** One line on what the model is. Gemini's, or the listing's own description. */
  line: string;
  url: string;
};

export type LeaderboardEntry = {
  id: string;
  name: string;
  maker: string;
  score: number;
  rank: number;
  /** Places moved since the last digest: positive is up. Null when there is nothing to compare with. */
  change: number | null;
  /** In the top list today but not last time. */
  isNew: boolean;
  url: string;
};

export type TrendingModel = { id: string; task: string | null; likes: number; downloads: number; url: string };

export type CoinPrice = { coin: string; symbol: string; usd: number; inr: number; change24h: number };

/** Numbers straight from public APIs, never written by the model. */
export type Radar = {
  newModels: ModelEntry[];
  /** Top 10 by intelligence. */
  leaderboard: LeaderboardEntry[];
  /** Top 5 by coding-agent score. */
  coding: LeaderboardEntry[];
  /** How many models have an intelligence score, for "#4 of 135". */
  rankedCount: number;
  trending: TrendingModel[];
  market: CoinPrice[];
};

export type Digest = {
  /** IST calendar day, YYYY-MM-DD. */
  day: string;
  tldr: string;
  /** Model that wrote the summaries, or null for the no-AI version. */
  aiModel: string | null;
  items: DigestItem[];
  radar: Radar;
  rejected: Rejected[];
};

export type Fetcher = {
  text(url: string, accept?: string): Promise<string>;
  json<T>(url: string): Promise<T>;
};
