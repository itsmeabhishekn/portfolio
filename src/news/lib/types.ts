/** Rows of news_digests and news_items, as the page reads them. Mirrors news-digest/src/types.ts. */
export type NewsTag = "Release" | "AI" | "Security" | "Career" | "Industry" | "Engineering" | "Gaming" | "Crypto" | "Gadgets";

/** Your field, AI, or Talk of the day. Digests before sections existed are all "field". */
export type NewsSection = "field" | "ai" | "talk";

export type NewsTerm = { term: string; explanation: string };

export type NewsItem = {
  id: number;
  rank: number;
  section: NewsSection;
  title: string;
  url: string;
  source: string;
  published_at: string | null;
  summary: string;
  why_it_matters: string;
  interview_angle: string;
  tag: NewsTag;
  terms: NewsTerm[];
  points: number | null;
  comments: number | null;
  comments_url: string | null;
};

export type ModelEntry = {
  id: string;
  name: string;
  maker: string;
  created: string;
  context: number | null;
  priceIn: number | null;
  priceOut: number | null;
  openWeight: boolean;
  modality: string;
  intelligence: number | null;
  codingAgent: number | null;
  rank: number | null;
  line: string;
  url: string;
};

export type LeaderboardEntry = {
  id: string;
  name: string;
  maker: string;
  score: number;
  rank: number;
  change: number | null;
  isNew: boolean;
  url: string;
};

export type TrendingModel = { id: string; task: string | null; likes: number; downloads: number; url: string };

export type CoinPrice = { coin: string; symbol: string; usd: number; inr: number; change24h: number };

export type Radar = {
  newModels: ModelEntry[];
  leaderboard: LeaderboardEntry[];
  coding: LeaderboardEntry[];
  rankedCount: number;
  trending: TrendingModel[];
  market: CoinPrice[];
};

export type Rejected = { title: string; source: string; url: string; verdict: string; reason: string };

/** One line of the archive: enough to list and step through days. */
export type DigestDay = {
  day: string;
  tldr: string;
  item_count: number;
  ai_model: string | null;
};

/** What one day shows besides its stories. Null on digests from before the radar existed. */
export type DayDetails = { radar: Radar | null; rejected: Rejected[] };
