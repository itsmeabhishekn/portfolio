/** One story as a source gives it, before ranking. */
export type Article = {
  title: string;
  url: string;
  /** Short source name shown on the card, e.g. "Hacker News" or "InfoQ". */
  source: string;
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

export type Tag = "Release" | "AI" | "Security" | "Career" | "Industry" | "Engineering";
export const TAGS: readonly Tag[] = ["Release", "AI", "Security", "Career", "Industry", "Engineering"];

export type Ranked = Article & {
  score: number;
  /** Topics that matched, best first. Used to pick a tag when the AI gives none. */
  topics: string[];
  /** Topics matched in the title itself. */
  titleTopics: string[];
};

export type Term = { term: string; explanation: string };

/** A story as it is saved and shown. */
export type DigestItem = Ranked & {
  summary: string;
  whyItMatters: string;
  interviewAngle: string;
  tag: Tag;
  terms: Term[];
};

export type Digest = {
  /** IST calendar day, YYYY-MM-DD. */
  day: string;
  tldr: string;
  /** Model that wrote the summaries, or null for the no-AI version. */
  aiModel: string | null;
  items: DigestItem[];
};

export type Fetcher = {
  text(url: string, accept?: string): Promise<string>;
  json<T>(url: string): Promise<T>;
};
