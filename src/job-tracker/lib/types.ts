export const STATUSES = [
  "new",
  "shortlisted",
  "applied",
  "interview",
  "offer",
  "rejected",
  "not_interested",
] as const;

export type JobStatus = (typeof STATUSES)[number];

export const STATUS_LABELS: Record<JobStatus, string> = {
  new: "New",
  shortlisted: "Shortlisted",
  applied: "Applied",
  interview: "Interview",
  offer: "Offer",
  rejected: "Rejected",
  not_interested: "Not a fit",
};

/** Why a job is not a fit (jobs.unfit_reasons). The crawler's fit rules use the same ids. */
export const UNFIT_REASONS = {
  outdated: "Out of date",
  women_only: "Women only",
  internship: "Internship or fresher",
  too_senior: "Too senior",
  wrong_stack: "Wrong tech stack",
  wrong_location: "Wrong location",
  low_salary: "Low salary",
  duplicate: "Repeated post",
  other: "Other",
} as const;

export type UnfitReason = keyof typeof UNFIT_REASONS;

/** Statuses where a follow-up still makes sense. */
export const OPEN_STATUSES: JobStatus[] = ["new", "shortlisted", "applied", "interview"];

export const SOURCE_LABELS: Record<string, string> = {
  infopark: "Infopark",
  technopark: "Technopark",
  cutshort: "Cutshort",
  instahyre: "Instahyre",
  shine: "Shine",
  himalayas: "Himalayas",
  adzuna: "Adzuna",
  "seek-alerts": "Seek alerts",
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
  careers: "Careers page",
  demo: "Demo",
};

export type SearchLink = { label: string; url: string };

export type Company = {
  id: string;
  name: string;
  website: string | null;
  careers_page: string | null;
  linkedin_company_url: string | null;
  size: string | null;
  industry: string | null;
  hq_location: string | null;
  public_contact_email: string | null;
  contact_email_source: string | null;
  recruiter_search_urls: SearchLink[] | null;
  enriched_at: string | null;
};

/** A job as listed on the board (description is loaded when the drawer opens). */
export type Job = {
  id: string;
  company_id: string | null;
  title: string;
  location: string | null;
  work_mode: "onsite" | "hybrid" | "remote" | "unknown";
  experience_range: string | null;
  salary: string | null;
  posted_date: string | null;
  deadline: string | null;
  source: string;
  source_url: string | null;
  apply_url: string | null;
  skills: string[];
  match_score: number;
  match_reasons: string[];
  status: JobStatus;
  notes: string | null;
  unfit_reasons: string[];
  unfit_comment: string | null;
  /** A crawler rule decided, not you. */
  unfit_auto: boolean;
  applied_date: string | null;
  follow_up_date: string | null;
  first_seen_at: string;
  first_seen_run_id: string | null;
  updated_at: string;
  company: Company | null;
};

export const JOB_LIST_COLUMNS =
  "id, company_id, title, location, work_mode, experience_range, salary, posted_date, deadline, source, source_url, apply_url, skills, match_score, match_reasons, status, notes, unfit_reasons, unfit_comment, unfit_auto, applied_date, follow_up_date, first_seen_at, first_seen_run_id, updated_at, company:companies(*)";

export type CrawlRun = {
  id: string;
  trigger: "schedule" | "manual";
  status: "queued" | "running" | "succeeded" | "partial" | "failed";
  requested_at: string;
  started_at: string | null;
  finished_at: string | null;
  jobs_found: number;
  jobs_new: number;
  source_stats: Record<string, { found: number; kept: number; new: number; ms: number }>;
  errors: Record<string, string>;
  run_url: string | null;
};

export type WatchlistEntry = {
  name: string;
  careers_url?: string;
  ats?: "greenhouse" | "lever" | "ashby";
  slug?: string;
};

export type Profile = {
  user_id: string;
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
  /** In LPA, for posts that ask. null until you fill them in. */
  previous_ctc: number | null;
  expected_ctc_min: number | null;
  expected_ctc_max: number | null;
  /** Master switch for the send-applications function. */
  email_sending: boolean;
};

/** Which PDF in public/ goes with an email. The function has the same ids. */
export const RESUMES = {
  backend: { label: "Backend resume", file: "/Abhishek_N_Backend.pdf" },
  full_stack: { label: "Full stack resume", file: "/Abhishek_N_Full_Stack.pdf" },
} as const;

export type Resume = keyof typeof RESUMES;

/** A row of application_emails. Only the function sets sending, sent and failed. */
export type ApplicationEmail = {
  id: string;
  /** null once the job is deleted. */
  job_id: string | null;
  to_email: string;
  email_source: string | null;
  subject: string;
  body: string;
  resume: Resume;
  status: "draft" | "skipped" | "queued" | "sending" | "sent" | "failed";
  queued_at: string | null;
  sent_at: string | null;
  error: string | null;
  updated_at: string;
};

export const APPLICATION_EMAIL_COLUMNS =
  "id, job_id, to_email, email_source, subject, body, resume, status, queued_at, sent_at, error, updated_at";

/** A line of the job post and the closest piece of my own work (job_semantic_matches.matches). */
export type WorkMatch = { asks: string; source: string; evidence: string };

/** Loaded when the drawer opens; not part of the board query. */
export type JobDetails = { description: string; history: StatusChange[]; workMatches: WorkMatch[] };

export type StatusChange = {
  id: number;
  from_status: JobStatus | null;
  to_status: JobStatus;
  changed_at: string;
};
