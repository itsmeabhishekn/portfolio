import { addDays, dayKey, weekMonday } from "@htracker/lib/dates";
import { isInAustralia } from "@job-tracker/lib/australia";
import { OPEN_STATUSES, SOURCE_LABELS, STATUS_LABELS, UNFIT_REASONS, type Job, type JobStatus } from "@job-tracker/lib/types";

export type Focus = "applied-today" | "new-today" | "applied-week" | "follow-ups" | "deadlines" | null;

/** Daily milestone: applications to send each day. */
export const DAILY_APPLY_GOAL = 5;

export type Filters = {
  search: string;
  status: JobStatus | "all";
  source: string;
  location: string;
  /** "australia": jobs in Australia (lib/australia.ts); "india": the rest. */
  country: "" | "india" | "australia";
  minScore: number;
  postedWithin: number | null;
  focus: Focus;
  /** Off by default: closed postings (see isClosed) are hidden automatically. */
  showClosed: boolean;
};

export type SortKey = "match_score" | "posted_date" | "deadline" | "company" | "status" | "first_seen_at";

export const unfitReasonLabel = (reason: string): string => UNFIT_REASONS[reason as keyof typeof UNFIT_REASONS] ?? reason;

/** First-seen day in the browser's time zone (IST for you). */
export function seenDay(job: Job): string {
  return dayKey(new Date(job.first_seen_at));
}

/** Not applied to yet: still in New or Shortlisted. */
export function isUndecided(job: Job): boolean {
  return job.status === "new" || job.status === "shortlisted";
}

/**
 * A posting you have not applied to whose deadline has passed. Hidden from the
 * board, not deleted: the crawler skips jobs it already stored, so a deleted
 * row would come back as New on the next crawl.
 */
export function isClosed(job: Job, today: string): boolean {
  return (
    isUndecided(job) &&
    Boolean(job.deadline) &&
    job.deadline!.slice(0, 10) < today
  );
}

export function matchesFocus(job: Job, focus: Focus, today: string): boolean {
  switch (focus) {
    case "applied-today":
      // applied_date is stamped once, on the first move to Applied, and kept
      // when the job moves on (interview, rejected), so it still counts.
      return job.applied_date === today;
    case "new-today":
      return seenDay(job) === today;
    case "applied-week":
      return Boolean(job.applied_date && job.applied_date >= weekMonday(today));
    case "follow-ups":
      return Boolean(job.follow_up_date && job.follow_up_date <= today && OPEN_STATUSES.includes(job.status));
    case "deadlines":
      return Boolean(
        job.deadline && job.deadline >= today && job.deadline <= addDays(today, 7) && (job.status === "new" || job.status === "shortlisted"),
      );
    default:
      return true;
  }
}

export function summarize(jobs: Job[], today: string) {
  return {
    appliedToday: jobs.filter((job) => matchesFocus(job, "applied-today", today)).length,
    newToday: jobs.filter((job) => matchesFocus(job, "new-today", today)).length,
    appliedThisWeek: jobs.filter((job) => matchesFocus(job, "applied-week", today)).length,
    followUpsDue: jobs.filter((job) => matchesFocus(job, "follow-ups", today)).length,
    deadlinesSoon: jobs.filter((job) => matchesFocus(job, "deadlines", today)).length,
  };
}

/** Cities that posts spell two ways. */
const SAME_PLACE = [
  ["bangalore", "bengaluru"],
  ["gurgaon", "gurugram"],
];

export function filterJobs(jobs: Job[], filters: Filters, today: string, ignoreStatus = false): Job[] {
  const needle = filters.search.trim().toLowerCase();
  const location = filters.location.trim().toLowerCase();
  const places = SAME_PLACE.find((names) => names.includes(location)) ?? [location];
  const postedFrom = filters.postedWithin ? addDays(today, -filters.postedWithin) : null;
  return jobs.filter((job) => {
    if (!ignoreStatus && filters.status !== "all" && job.status !== filters.status) return false;
    if (!filters.showClosed && isClosed(job, today)) return false;
    if (filters.source && job.source !== filters.source) return false;
    if (filters.country && (filters.country === "australia") !== isInAustralia(job.location)) return false;
    // Score cut-off only applies while deciding; never hide jobs already in your pipeline.
    if (isUndecided(job) && job.match_score < filters.minScore) return false;
    if (location && !places.some((place) => (job.location ?? "").toLowerCase().includes(place)) && !(location === "remote" && job.work_mode === "remote")) {
      return false;
    }
    // Age only matters for jobs still in New: never hide ones you shortlisted or
    // applied to, nor what a summary chip (closing this week, ...) counts.
    if (postedFrom && job.status === "new" && !filters.focus) {
      const posted = job.posted_date ?? seenDay(job);
      if (posted < postedFrom) return false;
    }
    if (!matchesFocus(job, filters.focus, today)) return false;
    if (needle) {
      const haystack = [job.title, job.company?.name, job.location, job.notes, job.unfit_comment, ...(job.skills ?? [])].join(" ").toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    return true;
  });
}

const STATUS_ORDER = Object.keys(STATUS_LABELS);

export function sortJobs(jobs: Job[], key: SortKey, direction: "asc" | "desc"): Job[] {
  const value = (job: Job): string | number => {
    switch (key) {
      case "company":
        return job.company?.name.toLowerCase() ?? "";
      case "status":
        return STATUS_ORDER.indexOf(job.status);
      case "match_score":
        return job.match_score;
      case "posted_date":
        return job.posted_date ?? job.first_seen_at.slice(0, 10);
      case "deadline":
        // Jobs without a deadline go last either way.
        return job.deadline ?? (direction === "asc" ? "9999" : "0000");
      default:
        return job.first_seen_at;
    }
  };
  const sign = direction === "asc" ? 1 : -1;
  return [...jobs].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va < vb) return -1 * sign;
    if (va > vb) return 1 * sign;
    return b.match_score - a.match_score;
  });
}

export function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source;
}

const csvCell = (value: unknown) => {
  const text = value === null || value === undefined ? "" : Array.isArray(value) ? value.join("; ") : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export function jobsToCsv(jobs: Job[]): string {
  const header = [
    "Title", "Company", "Status", "Score", "Location", "Work mode", "Experience", "Salary",
    "Posted", "Deadline", "Applied", "Follow-up", "Source", "Post URL", "Apply URL",
    "Website", "Careers page", "LinkedIn", "Contact email", "Skills", "Notes",
    "Not a fit because", "Not a fit comment", "Caught by a rule",
  ];
  const rows = jobs.map((job) => [
    job.title, job.company?.name, STATUS_LABELS[job.status], job.match_score, job.location, job.work_mode,
    job.experience_range, job.salary, job.posted_date, job.deadline, job.applied_date, job.follow_up_date,
    sourceLabel(job.source), job.source_url, job.apply_url, job.company?.website, job.company?.careers_page,
    job.company?.linkedin_company_url, job.company?.public_contact_email, job.skills, job.notes,
    job.unfit_reasons.map(unfitReasonLabel), job.unfit_comment, job.unfit_auto ? "yes" : "",
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}

export function downloadCsv(jobs: Job[], today: string) {
  const blob = new Blob([`﻿${jobsToCsv(jobs)}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `jobs-${today}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

/** "3 Dec" / "3 Dec 2025" for dates outside this year. */
export function shortDate(day: string | null, today: string): string {
  if (!day) return "";
  const [y, m, d] = day.slice(0, 10).split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    ...(String(y) !== today.slice(0, 4) ? { year: "numeric" } : {}),
  });
}

export function relativeTime(iso: string | null, now: number): string {
  if (!iso) return "";
  const minutes = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}
