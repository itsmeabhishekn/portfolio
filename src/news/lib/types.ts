/** Rows of news_digests and news_items, as the page reads them. */
export type NewsTag = "Release" | "AI" | "Security" | "Career" | "Industry" | "Engineering";

export const NEWS_TAGS: NewsTag[] = ["Engineering", "AI", "Security", "Release", "Career", "Industry"];

export type NewsTerm = { term: string; explanation: string };

export type NewsItem = {
  id: number;
  rank: number;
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

/** One line of the archive: enough to list and step through days. */
export type DigestDay = {
  day: string;
  tldr: string;
  item_count: number;
  ai_model: string | null;
};

export type Digest = DigestDay & { items: NewsItem[] };
