/**
 * Daily crawl: run every enabled source adapter, score and dedupe the jobs,
 * save them, enrich new companies, and record the run in crawl_runs.
 *
 *   npm run crawl          (needs SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, JOB_TRACKER_USER_ID)
 *   npm run crawl:dry      (prints what it would save; no writes; no keys needed)
 */
import { checkFit } from "./core/fit-rules.ts";
import { processJobs, type ScoredJob } from "./core/pipeline.ts";
import {
  companiesToEnrich,
  createServiceClient,
  deleteOldJobs,
  ensureCompanies,
  finishRun,
  hasRecentCrawl,
  hintsByCompany,
  loadProfile,
  markUnfit,
  runOwner,
  saveJobs,
  saveSemanticMatches,
  startRun,
  updateCompany,
  type RunSummary,
} from "./db/store.ts";
import { DEFAULT_PROFILE } from "./default-profile.ts";
import { enrichCompany, isSearchBlocked, SEARCH_BLOCKED_MESSAGE } from "./enrich/enrich.ts";
import { createTavilySearch } from "./enrich/web-search.ts";
import { createPoliteFetcher } from "./http/polite-fetch.ts";
import { addDays, istDay } from "./parse/dates.ts";
import { createLocalEmbedder, EMBEDDING_MODEL } from "./semantic/embedder.ts";
import { loadEvidence } from "./semantic/evidence.ts";
import { matchJobs, type SemanticMatch } from "./semantic/match.ts";
import { selectAdapters } from "./sources/index.ts";
import { describeError } from "./errors.ts";
import { startTelemetry, type Level } from "./telemetry.ts";
import type { CrawlContext, Profile, RawJob, SourceAdapter } from "./types.ts";

// Sources stop opening pages at the first limit and return what they have; the
// second is for one that hangs. The workflow itself stops at 45 minutes.
const SOURCE_BUDGET_MS = 15 * 60_000;
const SOURCE_TIMEOUT_MS = 20 * 60_000;
const SEMANTIC_TIMEOUT_MS = 5 * 60_000;
/** One web search each, so at most 930 a month of the 1,000 that are free. */
const ENRICH_LIMIT = 30;
/** Untouched jobs older than this are deleted from the board. */
const KEEP_DAYS = 7;
const MAX_LOOKBACK_DAYS = 60;

/** Does nothing unless OTEL_EXPORTER_OTLP_ENDPOINT is set (see telemetry.ts). */
const telemetry = await startTelemetry("job-crawler");

function log(message: string, level: Level = /FAILED/.test(message) ? "warn" : "info", attributes?: Record<string, string | number | undefined>) {
  console.log(`[${new Date().toISOString().slice(11, 19)}] ${message}`);
  telemetry.log(level, message, attributes);
}

type RunStatus = "succeeded" | "partial" | "failed" | "skipped";

/**
 * The numbers Grafana alerts on. job_crawl_last_run_timestamp_seconds is the
 * heartbeat: "no crawl for 26 hours" is time() minus its newest value. Dry runs
 * record nothing, so a local test never hides a missed production crawl.
 */
function recordRun(status: RunStatus, startedAt: number, totals: Record<string, number> = {}) {
  telemetry.gauge("job_crawl_last_run_timestamp_seconds", Math.floor(Date.now() / 1000), { status }, "When the last crawl ended, by status (unix seconds)");
  telemetry.gauge("job_crawl_run_duration_seconds", (Date.now() - startedAt) / 1000, { status });
  for (const [name, value] of Object.entries(totals)) telemetry.gauge(`job_crawl_${name}`, value);
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms / 60_000} min`)), ms);
    }),
  ]);
}

/** Days of posts to fetch: this run's choice (LOOKBACK_DAYS) or the profile's. */
function lookbackDays(profile: Profile): number {
  const text = process.env.LOOKBACK_DAYS?.trim();
  if (!text) return profile.lookback_days;
  const days = Number(text);
  if (!Number.isInteger(days) || days < 1 || days > MAX_LOOKBACK_DAYS) {
    throw new Error(`LOOKBACK_DAYS must be a whole number from 1 to ${MAX_LOOKBACK_DAYS}, not "${text}".`);
  }
  return days;
}

type SourceResult = { adapter: SourceAdapter; raw: RawJob[]; ms: number; error?: string; warnings: string[] };

async function runSources(adapters: SourceAdapter[], ctx: CrawlContext): Promise<SourceResult[]> {
  // Sources run in parallel; the fetcher still spaces requests per domain.
  return Promise.all(
    adapters.map(async (adapter) => {
      const started = Date.now();
      const warnings: string[] = [];
      const own: CrawlContext = {
        ...ctx,
        warn: (message) => {
          warnings.push(message);
          log(`${adapter.id}: ${message}`, "warn", { source: adapter.id });
        },
      };
      try {
        const raw = await withTimeout(adapter.fetchJobs(own), SOURCE_TIMEOUT_MS, adapter.id);
        log(`${adapter.id}: ${raw.length} jobs in ${Math.round((Date.now() - started) / 1000)}s`, "info", { source: adapter.id, jobs_found: raw.length });
        return { adapter, raw, ms: Date.now() - started, warnings };
      } catch (error) {
        const message = describeError(error);
        log(`${adapter.id}: FAILED: ${message}`, "warn", { source: adapter.id });
        return { adapter, raw: [], ms: Date.now() - started, error: message, warnings };
      }
    }),
  );
}

async function semanticMatches(jobs: ScoredJob[]): Promise<{ job: ScoredJob; match: SemanticMatch }[]> {
  const started = Date.now();
  const matches = await matchJobs(jobs, await loadEvidence(), await createLocalEmbedder());
  const rows = jobs.flatMap((job, i) => (matches[i] ? [{ job, match: matches[i] }] : []));
  log(`semantic: matched ${rows.length} of ${jobs.length} jobs in ${Math.round((Date.now() - started) / 1000)}s`);
  return rows;
}

function printSemantic(rows: { job: ScoredJob; match: SemanticMatch }[]) {
  for (const { job, match } of [...rows].sort((a, b) => b.job.score - a.job.score)) {
    console.log(`\n${job.score}  ${match.similarity.toFixed(3)}  ${job.title} (${job.company})`);
    for (const { asks, source, evidence } of match.matches) {
      console.log(`    asks: ${asks.replace(/\s+/g, " ")}\n    you:  ${source}: ${evidence.slice(0, 120)}`);
    }
  }
}

function printJobs(jobs: ScoredJob[], minScore: number) {
  const rows = [...jobs].sort((a, b) => b.score - a.score);
  for (const job of rows) {
    const mark = job.score >= minScore ? " " : "·";
    console.log(`${mark}${String(job.score).padStart(3)}  ${job.source.padEnd(10)} ${job.title.slice(0, 50).padEnd(50)} ${job.company.slice(0, 28).padEnd(28)} ${job.location ?? ""}`);
  }
}

async function main(startedAt: number) {
  const dryRun = process.env.DRY_RUN === "1";
  const only = process.env.ONLY_SOURCES?.split(",").map((s) => s.trim()).filter(Boolean);
  const runIdFromEnv = process.env.CRAWL_RUN_ID?.trim() || undefined;
  const runUrl =
    process.env.GITHUB_RUN_ID && process.env.GITHUB_REPOSITORY
      ? `${process.env.GITHUB_SERVER_URL ?? "https://github.com"}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`
      : undefined;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const db = url && key ? createServiceClient(url, key) : null;
  if (!db && !dryRun) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or DRY_RUN=1).");

  let userId = process.env.JOB_TRACKER_USER_ID?.trim() || null;
  if (db && runIdFromEnv) userId = (await runOwner(db, runIdFromEnv)) ?? userId;
  if (db && !userId) throw new Error("Set JOB_TRACKER_USER_ID to your Supabase auth user id.");

  const skipHours = Number(process.env.SKIP_IF_CRAWLED_WITHIN_HOURS || 0);
  if (db && userId && !dryRun && !runIdFromEnv && skipHours > 0 && (await hasRecentCrawl(db, userId, skipHours))) {
    log(`skipped: a crawl already finished in the last ${skipHours} hours`);
    recordRun("skipped", startedAt);
    return;
  }

  const profile: Profile = db && userId ? await loadProfile(db, userId) : DEFAULT_PROFILE;
  const runId = db && userId && !dryRun ? await startRun(db, userId, runIdFromEnv, runUrl) : undefined;
  log(`run ${runId ?? "(dry)"}: profile has ${profile.keywords.length} keywords, ${profile.watchlist.length} watchlist entries`);

  try {
    const http = createPoliteFetcher();
    const today = istDay();
    const days = lookbackDays(profile);
    const ctx: CrawlContext = {
      profile,
      http,
      today,
      since: addDays(today, -days),
      stopAt: Date.now() + SOURCE_BUDGET_MS,
      log,
      warn: log,
    };
    log(`posts from the last ${days} days, in ${profile.locations.join(", ")}`);
    const adapters = selectAdapters(profile.sources, only);
    const results = await runSources(adapters, ctx);

    const all: ScoredJob[] = [];
    const sourceStats: Record<string, { found: number; kept: number; new: number; ms: number }> = {};
    const errors: Record<string, string> = {};
    for (const result of results) {
      const { jobs, counts } = processJobs(result.raw, profile);
      all.push(...jobs);
      sourceStats[result.adapter.id] = { found: counts.found, kept: counts.kept, new: 0, ms: result.ms };
      const messages = [result.error, ...result.warnings].filter(Boolean);
      if (messages.length > 0) errors[result.adapter.id] = messages.join(" | ").slice(0, 2_000);
    }
    // The same job can come from two sources; keep one.
    const { jobs } = processJobs(all, profile);
    log(`${jobs.length} jobs after scoring and dedupe (${http.requestCount()} requests)`);

    const unfitJobs = jobs.flatMap((job) => {
      const unfit = checkFit(job, profile);
      return unfit ? [{ job, dedupeKey: job.dedupeKey, unfit }] : [];
    });

    if (dryRun || !db || !userId || !runId) {
      printJobs(jobs, profile.min_score);
      for (const { job, unfit } of unfitJobs) {
        console.log(`not a fit: ${job.title} (${job.company}): ${unfit.reasons.join(", ")}. ${unfit.comment}`);
      }
      printSemantic(await withTimeout(semanticMatches(jobs), SEMANTIC_TIMEOUT_MS, "semantic matching"));
      console.log(JSON.stringify({ sourceStats, errors }, null, 2));
      return;
    }

    const companyIds = await ensureCompanies(db, userId, jobs);
    const { inserted } = await saveJobs(db, userId, runId, jobs, companyIds);
    const insertedKeys = new Set(inserted);
    for (const job of jobs) {
      if (!insertedKeys.has(job.dedupeKey)) continue;
      // A careers page can hand off to an ATS board, so the source may differ from the adapter.
      (sourceStats[job.source] ??= { found: 0, kept: 0, new: 0, ms: 0 }).new += 1;
    }
    log(`saved: ${inserted.length} new, ${jobs.length - inserted.length} updated`);

    // Jobs are saved by now: a failure here only leaves them in New.
    try {
      const caught = unfitJobs.filter(({ dedupeKey }) => insertedKeys.has(dedupeKey));
      await markUnfit(db, userId, caught);
      log(`not a fit: ${caught.length} new jobs`);
    } catch (error) {
      errors.fit_rules = describeError(error);
      log(`not a fit: FAILED: ${errors.fit_rules}`);
    }

    try {
      log(`deleted ${await deleteOldJobs(db, userId, today, KEEP_DAYS)} old untouched jobs`);
    } catch (error) {
      errors.cleanup = describeError(error);
      log(`cleanup: FAILED: ${errors.cleanup}`);
    }

    // Enrichment failures never fail the run.
    try {
      const hints = hintsByCompany(jobs);
      const keyById = new Map([...companyIds].map(([k, id]) => [id, k]));
      // Best matches first: those are the companies you will write to.
      const bestFirst = [...jobs].filter((job) => job.score >= profile.min_score).sort((a, b) => b.score - a.score);
      const wanted = [...new Set(bestFirst.flatMap((job) => companyIds.get(job.companyKey) ?? []))];
      const targets = await companiesToEnrich(db, userId, wanted, ENRICH_LIMIT);
      const searchKey = process.env.TAVILY_API_KEY?.trim();
      const search = searchKey ? createTavilySearch(searchKey) : undefined;
      let emails = 0;
      for (const company of targets) {
        const patch = await enrichCompany(company, hints.get(keyById.get(company.id) ?? "") ?? {}, http, log, search);
        if (patch.public_contact_email) emails += 1;
        await updateCompany(db, company.id, patch);
      }
      if (isSearchBlocked(http)) errors.enrichment = SEARCH_BLOCKED_MESSAGE;
      log(`enriched ${targets.length} companies, ${emails} new contact emails`);
    } catch (error) {
      errors.enrichment = describeError(error);
    }

    // Shown in the job drawer. Never changes scores and never fails the run.
    try {
      const rows = await withTimeout(semanticMatches(jobs), SEMANTIC_TIMEOUT_MS, "semantic matching");
      await saveSemanticMatches(db, userId, EMBEDDING_MODEL, rows);
    } catch (error) {
      errors.semantic = describeError(error);
      log(`semantic: FAILED: ${errors.semantic}`);
    }

    const failed = results.filter((r) => r.error).length;
    const summary: RunSummary = {
      status: failed === 0 ? "succeeded" : failed === results.length ? "failed" : "partial",
      jobs_found: results.reduce((sum, r) => sum + r.raw.length, 0),
      jobs_new: inserted.length,
      source_stats: sourceStats,
      errors,
    };
    await finishRun(db, runId, summary);

    // Per source: an adapter that keeps finding 0 jobs is usually a broken scraper.
    for (const result of results) {
      const source = result.adapter.id;
      telemetry.gauge("job_crawl_source_jobs_found", result.raw.length, { source });
      telemetry.gauge("job_crawl_source_failed", result.error ? 1 : 0, { source });
      telemetry.gauge("job_crawl_source_warnings", result.warnings.length, { source });
      telemetry.gauge("job_crawl_source_duration_seconds", result.ms / 1000, { source });
    }
    // Kept and new can include ATS boards a careers page handed off to.
    for (const [source, stats] of Object.entries(sourceStats)) {
      telemetry.gauge("job_crawl_source_jobs_kept", stats.kept, { source });
      telemetry.gauge("job_crawl_source_jobs_new", stats.new, { source });
    }
    recordRun(summary.status as RunStatus, startedAt, {
      jobs_found: summary.jobs_found,
      jobs_kept: jobs.length,
      jobs_new: summary.jobs_new,
      sources_failed: failed,
      errors: Object.keys(errors).length,
      http_requests: http.requestCount(),
    });
    log(`run ${summary.status}: ${summary.jobs_found} found, ${summary.jobs_new} new`, summary.status === "succeeded" ? "info" : "warn", {
      event: "run_finished",
      status: summary.status,
      jobs_found: summary.jobs_found,
      jobs_new: summary.jobs_new,
      errors: Object.keys(errors).join(",") || undefined,
    });
  } catch (error) {
    if (db && runId) {
      await finishRun(db, runId, {
        status: "failed",
        jobs_found: 0,
        jobs_new: 0,
        source_stats: {},
        errors: { run: describeError(error) },
      }).catch(() => undefined);
    }
    throw error;
  }
}

const startedAt = Date.now();
main(startedAt)
  .catch((error) => {
    console.error(error);
    // A dry run records no metrics, but its error is still logged.
    if (process.env.DRY_RUN !== "1") recordRun("failed", startedAt);
    telemetry.log("error", `run failed: ${describeError(error)}`, { event: "run_finished", status: "failed" });
    process.exitCode = 1;
  })
  // Send what is buffered before exiting (at most 15 s; never fails the run).
  .finally(() => telemetry.shutdown());
