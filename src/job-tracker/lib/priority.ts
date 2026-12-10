import { dayKey, parseDay } from "@htracker/lib/dates";
import type { Job } from "@job-tracker/lib/types";

/**
 * "Apply first" priority: how worthwhile it is to apply to a job *now*,
 * from its match score and its timing.
 *
 *   priority = 100 × quality × freshness × urgency
 *
 * quality    (score/100)²: match still dominates, and squaring widens the gap
 *            between a strong and an average match (0.9 → 0.81, 0.6 → 0.36).
 * freshness  Early applicants get read; a posting gets flooded and goes stale.
 *            Halves every FRESH_HALF_LIFE days, but never below FRESH_FLOOR,
 *            so a great match is never buried just for being old.
 * urgency    Up to +DEADLINE_BOOST as a known deadline gets close (last
 *            DEADLINE_WINDOW days), and ×EXPIRED once it has passed.
 *
 * Worked examples (today = posted day unless stated):
 *   94 match, posted 20 days ago  → 0.88 × 0.62        ≈ 55
 *   70 match, posted today        → 0.49 × 1.00        ≈ 49
 *   94 match, posted 45 days ago  → 0.88 × 0.46        ≈ 41
 *   80 match, closes tomorrow     → 0.64 × 1.00 × 1.26 ≈ 80
 */
export const FRESH_HALF_LIFE = 14;
export const FRESH_FLOOR = 0.4;
export const DEADLINE_WINDOW = 7;
export const DEADLINE_BOOST = 0.3;
export const EXPIRED = 0.15;

const DAY_MS = 86_400_000;

/** Whole days from `from` to `to` (both YYYY-MM-DD, local calendar). */
function daysBetween(from: string, to: string): number {
  return Math.round((parseDay(to).getTime() - parseDay(from).getTime()) / DAY_MS);
}

export type Priority = {
  /** 0–100, higher = apply sooner. Can exceed the match score with a deadline boost, capped at 100. */
  value: number;
  /** Short human reasons, most important first. */
  reasons: string[];
};

export function applyPriority(job: Job, today: string): Priority {
  const reasons: string[] = [];

  const quality = (Math.max(0, Math.min(100, job.match_score)) / 100) ** 2;

  // Age from the posting date; fall back to when the crawler first saw it.
  const posted = job.posted_date?.slice(0, 10) ?? dayKey(new Date(job.first_seen_at));
  const age = Math.max(0, daysBetween(posted, today));
  const freshness = FRESH_FLOOR + (1 - FRESH_FLOOR) * 0.5 ** (age / FRESH_HALF_LIFE);
  if (age <= 2) reasons.push(age === 0 ? "Posted today" : `Posted ${age}d ago`);
  else if (age >= FRESH_HALF_LIFE) reasons.push(`Posted ${age}d ago, likely crowded`);

  let urgency = 1;
  if (job.deadline) {
    const left = daysBetween(today, job.deadline.slice(0, 10));
    if (left < 0) {
      urgency = EXPIRED;
      reasons.unshift("Deadline passed");
    } else if (left <= DEADLINE_WINDOW) {
      urgency = 1 + DEADLINE_BOOST * (1 - left / DEADLINE_WINDOW);
      reasons.unshift(left === 0 ? "Closes today" : `Closes in ${left}d`);
    }
  }

  reasons.unshift(`Match ${job.match_score}`);

  const value = Math.min(100, Math.round(100 * quality * freshness * urgency));
  return { value, reasons };
}

/** Comparator: highest priority first, then higher match, then newer. */
export function byApplyPriority(today: string) {
  const cache = new Map<string, number>();
  const value = (job: Job) => {
    let v = cache.get(job.id);
    if (v === undefined) {
      v = applyPriority(job, today).value;
      cache.set(job.id, v);
    }
    return v;
  };
  return (a: Job, b: Job) =>
    value(b) - value(a) || b.match_score - a.match_score || b.first_seen_at.localeCompare(a.first_seen_at);
}
