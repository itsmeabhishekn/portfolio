export type WorkMode = "onsite" | "hybrid" | "remote" | "unknown";

export type JobStatus =
  | "new"
  | "shortlisted"
  | "applied"
  | "interview"
  | "offer"
  | "rejected"
  | "not_interested";

export type AtsKind = "greenhouse" | "lever" | "ashby";

export type WatchlistEntry = {
  name: string;
  careers_url?: string;
  ats?: AtsKind;
  slug?: string;
};

/** Mirrors public.job_profile. */
export type Profile = {
  keywords: string[];
  core_skills: string[];
  learning_skills: string[];
  locations: string[];
  remote_ok: boolean;
  exp_min: number;
  exp_max: number;
  excluded_companies: string[];
  watchlist: WatchlistEntry[];
  sources: string[];
  min_score: number;
  lookback_days: number;
};

/** What we learn about a company from the job post itself. */
export type CompanyHints = {
  website?: string;
  careersPage?: string;
  linkedin?: string;
  email?: string;
  emailSource?: string;
  size?: string;
  industry?: string;
  hq?: string;
};

/** One job as an adapter found it, before scoring and dedupe. */
export type RawJob = {
  source: string;
  sourceUrl: string;
  applyUrl?: string;
  title: string;
  company: string;
  location?: string;
  workMode?: WorkMode;
  experienceText?: string;
  expMin?: number | null;
  expMax?: number | null;
  salary?: string;
  /** YYYY-MM-DD */
  postedDate?: string;
  /** YYYY-MM-DD */
  deadline?: string;
  description?: string;
  skills?: string[];
  companyHints?: CompanyHints;
  /**
   * The source shows only the listing (title, company, place), not the ad, so
   * the skills can't be checked: an engineering title is enough to keep it.
   */
  titleOnly?: boolean;
};

export type Fetcher = {
  /** Polite GET: robots.txt, per-domain rate limit, honest User-Agent. */
  get(url: string, init?: { headers?: Record<string, string>; accept?: string }): Promise<Response>;
  text(url: string, init?: { headers?: Record<string, string> }): Promise<string>;
  json<T = unknown>(url: string, init?: { headers?: Record<string, string> }): Promise<T>;
};

export type CrawlContext = {
  profile: Profile;
  http: Fetcher;
  /** Oldest posted date we care about (YYYY-MM-DD, IST). */
  since: string;
  /** Today in IST (YYYY-MM-DD). */
  today: string;
  /** Epoch ms: stop opening pages after this and return what you have. */
  stopAt: number;
  log: (message: string) => void;
  /** A part of the source failed or was skipped (one company, one page). Saved in crawl_runs.errors. */
  warn: (message: string) => void;
};

export interface SourceAdapter {
  /** Stable id, used in job_profile.sources, jobs.source and crawl_runs stats. */
  id: string;
  label: string;
  fetchJobs(ctx: CrawlContext): Promise<RawJob[]>;
}

/** Thrown when robots.txt disallows a URL: the source is skipped, not retried. */
export class RobotsDisallowedError extends Error {
  constructor(public readonly url: string) {
    super(`robots.txt disallows ${url}`);
    this.name = "RobotsDisallowedError";
  }
}

export class HttpError extends Error {
  constructor(
    public readonly url: string,
    public readonly status: number,
  ) {
    super(`HTTP ${status} for ${url}`);
    this.name = "HttpError";
  }
}
