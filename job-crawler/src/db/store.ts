import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Unfit } from "../core/fit-rules.ts";
import type { ScoredJob } from "../core/pipeline.ts";
import type { CompanyPatch, CompanyRecord } from "../enrich/enrich.ts";
import type { SemanticMatch } from "../semantic/match.ts";
import { addDays } from "../parse/dates.ts";
import type { CompanyHints, Profile } from "../types.ts";

export type RunStatus = "running" | "succeeded" | "partial" | "failed";

export type RunSummary = {
  status: RunStatus;
  jobs_found: number;
  jobs_new: number;
  source_stats: Record<string, unknown>;
  errors: Record<string, string>;
};

const chunk = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, i * size + size));

function check<T>(result: { data: T; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}

/** Service-role client. Bypasses RLS: only ever used server-side. */
export function createServiceClient(url: string, serviceKey: string): SupabaseClient {
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function runOwner(db: SupabaseClient, runId: string): Promise<string | null> {
  const { data } = await db.from("crawl_runs").select("user_id").eq("id", runId).maybeSingle();
  return (data?.user_id as string | undefined) ?? null;
}

/** The profile row; created with the column defaults the first time. */
export async function loadProfile(db: SupabaseClient, userId: string): Promise<Profile> {
  const existing = check(await db.from("job_profile").select("*").eq("user_id", userId).maybeSingle(), "load profile");
  if (existing) return existing as Profile;
  return check(
    await db.from("job_profile").insert({ user_id: userId }).select("*").single(),
    "create profile",
  ) as Profile;
}

export async function startRun(db: SupabaseClient, userId: string, runId: string | undefined, runUrl: string | undefined): Promise<string> {
  const started = { status: "running", started_at: new Date().toISOString(), run_url: runUrl ?? null };
  if (runId) {
    check(await db.from("crawl_runs").update(started).eq("id", runId).select("id").single(), "start run");
    return runId;
  }
  const row = check(
    await db.from("crawl_runs").insert({ user_id: userId, trigger: "schedule", ...started }).select("id").single(),
    "create run",
  ) as { id: string };
  return row.id;
}

export async function finishRun(db: SupabaseClient, runId: string, summary: RunSummary): Promise<void> {
  check(
    await db
      .from("crawl_runs")
      .update({ ...summary, finished_at: new Date().toISOString() })
      .eq("id", runId)
      .select("id")
      .single(),
    "finish run",
  );
}

/** Company id by normalised name, creating rows for new companies. */
export async function ensureCompanies(db: SupabaseClient, userId: string, jobs: ScoredJob[]): Promise<Map<string, string>> {
  const byKey = new Map<string, string>();
  for (const job of jobs) if (!byKey.has(job.companyKey)) byKey.set(job.companyKey, job.company);
  const ids = new Map<string, string>();
  for (const keys of chunk([...byKey.keys()], 100)) {
    check(
      await db
        .from("companies")
        .upsert(keys.map((key) => ({ user_id: userId, name: byKey.get(key)!, name_key: key })), {
          onConflict: "user_id,name_key",
          ignoreDuplicates: true,
        }),
      "insert companies",
    );
    const rows = check(
      await db.from("companies").select("id, name_key").eq("user_id", userId).in("name_key", keys),
      "read companies",
    ) as { id: string; name_key: string }[];
    for (const row of rows) ids.set(row.name_key, row.id);
  }
  return ids;
}

/** Columns the crawler owns. Status, notes and dates you set are never sent. */
function crawlFields(job: ScoredJob, userId: string, companyId: string | undefined, runId: string) {
  return {
    user_id: userId,
    company_id: companyId ?? null,
    dedupe_key: job.dedupeKey,
    title: job.title,
    location: job.location ?? null,
    work_mode: job.workMode ?? "unknown",
    experience_range: job.experienceText || null,
    exp_min: job.expMin ?? null,
    exp_max: job.expMax ?? null,
    salary: job.salary ?? null,
    posted_date: job.postedDate ?? null,
    deadline: job.deadline ?? null,
    source: job.source,
    source_url: job.sourceUrl,
    apply_url: job.applyUrl ?? job.sourceUrl,
    description: job.description ? job.description.slice(0, 20_000) : null,
    skills: job.skills,
    match_score: job.score,
    match_reasons: job.reasons,
    last_seen_at: new Date().toISOString(),
    last_seen_run_id: runId,
  };
}

/**
 * Insert new jobs and refresh crawler-owned fields on known ones. Existing
 * rows keep status, notes, applied/follow-up dates and first_seen_*.
 */
export async function saveJobs(
  db: SupabaseClient,
  userId: string,
  runId: string,
  jobs: ScoredJob[],
  companyIds: Map<string, string>,
): Promise<{ inserted: string[]; updated: number }> {
  const known = new Set<string>();
  for (const keys of chunk(jobs.map((job) => job.dedupeKey), 100)) {
    const rows = check(
      await db.from("jobs").select("dedupe_key").eq("user_id", userId).in("dedupe_key", keys),
      "read existing jobs",
    ) as { dedupe_key: string }[];
    rows.forEach((row) => known.add(row.dedupe_key));
  }

  const fresh = jobs.filter((job) => !known.has(job.dedupeKey));
  const seen = jobs.filter((job) => known.has(job.dedupeKey));

  for (const batch of chunk(fresh, 50)) {
    check(
      await db.from("jobs").upsert(
        batch.map((job) => ({ ...crawlFields(job, userId, companyIds.get(job.companyKey), runId), first_seen_run_id: runId })),
        { onConflict: "user_id,dedupe_key", ignoreDuplicates: true },
      ),
      "insert jobs",
    );
  }
  for (const batch of chunk(seen, 50)) {
    check(
      await db
        .from("jobs")
        .upsert(batch.map((job) => crawlFields(job, userId, companyIds.get(job.companyKey), runId)), {
          onConflict: "user_id,dedupe_key",
        }),
      "update jobs",
    );
  }
  return { inserted: fresh.map((job) => job.dedupeKey), updated: seen.length };
}

/** True if a crawl finished in the last `hours`; the backup run then has nothing to do. */
export async function hasRecentCrawl(db: SupabaseClient, userId: string, hours: number): Promise<boolean> {
  const since = new Date(Date.now() - hours * 3_600_000).toISOString();
  const rows = check(
    await db
      .from("crawl_runs")
      .select("id")
      .eq("user_id", userId)
      .in("status", ["succeeded", "partial"])
      .gte("finished_at", since)
      .limit(1),
    "look for a recent crawl",
  ) as { id: string }[];
  return rows.length > 0;
}

/**
 * Delete old jobs you never touched: still in New, no notes, no follow-up, not
 * moved back from "Not a fit". Every job stays at least three days so you get
 * to see it. A job without a posted date goes once sites stop listing it;
 * deleting it earlier would bring it back as new.
 */
export async function deleteOldJobs(db: SupabaseClient, userId: string, today: string, keepDays: number): Promise<number> {
  const untouched = () =>
    db
      .from("jobs")
      .delete()
      .eq("user_id", userId)
      .eq("status", "new")
      .eq("unfit_auto", false)
      .or("notes.is.null,notes.eq.")
      .is("follow_up_date", null);
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const dated = check(
    await untouched().lt("posted_date", addDays(today, -keepDays)).lt("first_seen_at", daysAgo(3)).select("id"),
    "delete old jobs",
  ) as { id: string }[];
  const undated = check(
    await untouched().is("posted_date", null).lt("last_seen_at", daysAgo(keepDays)).select("id"),
    "delete old undated jobs",
  ) as { id: string }[];
  return dated.length + undated.length;
}

/**
 * Move new jobs that a fit rule caught to "Not a fit". Call it for jobs this
 * run inserted only, so a job you moved back to New is not moved again.
 */
export async function markUnfit(db: SupabaseClient, userId: string, rows: { dedupeKey: string; unfit: Unfit }[]): Promise<void> {
  for (const { dedupeKey, unfit } of rows) {
    check(
      await db
        .from("jobs")
        .update({ status: "not_interested", unfit_reasons: unfit.reasons, unfit_comment: unfit.comment, unfit_auto: true })
        .eq("user_id", userId)
        .eq("dedupe_key", dedupeKey)
        .eq("status", "new")
        .select("id"),
      "mark jobs that are not a fit",
    );
  }
}

/**
 * Work matches for the job drawer, kept next to the rule score so the two can
 * be compared. A separate table: the board query does not need them.
 */
export async function saveSemanticMatches(
  db: SupabaseClient,
  userId: string,
  model: string,
  rows: { job: ScoredJob; match: SemanticMatch }[],
): Promise<void> {
  for (const batch of chunk(rows, 50)) {
    const saved = check(
      await db.from("jobs").select("id, dedupe_key").eq("user_id", userId).in("dedupe_key", batch.map(({ job }) => job.dedupeKey)),
      "read job ids",
    ) as { id: string; dedupe_key: string }[];
    const ids = new Map(saved.map((row) => [row.dedupe_key, row.id]));
    check(
      await db.from("job_semantic_matches").upsert(
        batch
          .filter(({ job }) => ids.has(job.dedupeKey))
          .map(({ job, match }) => ({
            job_id: ids.get(job.dedupeKey)!,
            user_id: userId,
            rule_score: job.score,
            similarity: match.similarity,
            matches: match.matches,
            model,
            updated_at: new Date().toISOString(),
          })),
        { onConflict: "job_id" },
      ),
      "save semantic matches",
    );
  }
}

/** The given companies that were never enriched, or not for 30 days. Keeps the order of `ids`. */
export async function companiesToEnrich(db: SupabaseClient, userId: string, ids: string[], limit: number): Promise<CompanyRecord[]> {
  if (ids.length === 0) return [];
  const staleBefore = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
  const rows: CompanyRecord[] = [];
  for (const batch of chunk(ids, 100)) {
    const data = check(
      await db
        .from("companies")
        .select("*")
        .eq("user_id", userId)
        .in("id", batch)
        .or(`enriched_at.is.null,enriched_at.lt."${staleBefore}"`),
      "read companies to enrich",
    ) as CompanyRecord[];
    rows.push(...data);
  }
  const order = new Map(ids.map((id, index) => [id, index]));
  return rows
    .sort((a, b) => Number(Boolean(a.enriched_at)) - Number(Boolean(b.enriched_at)) || order.get(a.id)! - order.get(b.id)!)
    .slice(0, limit);
}

export async function updateCompany(db: SupabaseClient, id: string, patch: CompanyPatch): Promise<void> {
  check(await db.from("companies").update(patch).eq("id", id).select("id").single(), "update company");
}

/** Merge hints from every job of a company (first non-empty value wins). */
export function hintsByCompany(jobs: ScoredJob[]): Map<string, CompanyHints> {
  const merged = new Map<string, CompanyHints>();
  for (const job of jobs) {
    const current = merged.get(job.companyKey) ?? {};
    const hints = job.companyHints ?? {};
    for (const [key, value] of Object.entries(hints) as [keyof CompanyHints, string | undefined][]) {
      if (value && !current[key]) current[key] = value;
    }
    merged.set(job.companyKey, current);
  }
  return merged;
}
