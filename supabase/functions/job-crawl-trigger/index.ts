// "Run crawl now" for /job-tracker.
//
// The site is a static export, so it cannot hold a GitHub token. This function
// checks the caller is the signed-in, allowlisted owner, creates a queued
// crawl_runs row, and starts the job-crawl GitHub Actions workflow with it.
//
// Secrets (supabase secrets set ...):
//   GITHUB_DISPATCH_TOKEN  fine-grained PAT, this repo only, "Actions: read and write"
//   GITHUB_REPO            owner/repo, e.g. itsmeabhishekn/portfolio
//   GITHUB_WORKFLOW        optional, default job-crawl.yml
//   GITHUB_REF             optional, default main
//   ALLOWED_ORIGINS        optional, comma separated, e.g. https://abhishekn.dev,http://localhost:3000
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.

import { createClient } from "npm:@supabase/supabase-js@2";
import { edgeTelemetry } from "../_shared/telemetry.ts";

const telemetry = edgeTelemetry("job-crawl-trigger");

const STALE_QUEUED_MINUTES = 30;
const MIN_MINUTES_BETWEEN_RUNS = 10;
const MAX_DAYS = 60;

function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = (Deno.env.get("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  const allowOrigin = allowed.length === 0 ? "*" : origin && allowed.includes(origin) ? origin : allowed[0];
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

Deno.serve(telemetry.serve(async (req) => {
  const cors = corsHeaders(req.headers.get("Origin"));
  const reply = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "POST only" });

  // Optional {"days": 10}: how old a post may be, for this run only.
  const body = await req.json().catch(() => null);
  const days = body?.days;
  if (days !== undefined && (!Number.isInteger(days) || days < 1 || days > MAX_DAYS)) {
    return reply(400, { error: `days must be a whole number from 1 to ${MAX_DAYS}.` });
  }

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const token = Deno.env.get("GITHUB_DISPATCH_TOKEN");
  const repo = Deno.env.get("GITHUB_REPO");
  const workflow = Deno.env.get("GITHUB_WORKFLOW") ?? "job-crawl.yml";
  const ref = Deno.env.get("GITHUB_REF") ?? "main";
  if (!token || !repo) {
    telemetry.log("error", "GITHUB_DISPATCH_TOKEN or GITHUB_REPO is not set", { event: "dispatch", outcome: "misconfigured" });
    return reply(500, { error: "GITHUB_DISPATCH_TOKEN and GITHUB_REPO are not set on the function." });
  }

  // Who is calling? Use their JWT, and the same allowlist check as RLS.
  const authHeader = req.headers.get("Authorization") ?? "";
  const asUser = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error: userError } = await asUser.auth.getUser();
  if (userError || !userData.user) return reply(401, { error: "Sign in first." });
  const { data: allowed, error: allowError } = await asUser.rpc("jt_is_allowed");
  if (allowError || allowed !== true) return reply(403, { error: "This account is not on the allowlist." });
  const userId = userData.user.id;

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  // A run that GitHub never picked up should not block new ones forever.
  const staleBefore = new Date(Date.now() - STALE_QUEUED_MINUTES * 60_000).toISOString();
  await admin
    .from("crawl_runs")
    .update({ status: "failed", finished_at: new Date().toISOString(), errors: { run: "never started (GitHub did not pick it up)" } })
    .eq("user_id", userId)
    .eq("status", "queued")
    .lt("requested_at", staleBefore);

  // One run at a time, and not more often than every few minutes.
  const recentSince = new Date(Date.now() - MIN_MINUTES_BETWEEN_RUNS * 60_000).toISOString();
  const { data: active } = await admin
    .from("crawl_runs")
    .select("id, status, requested_at")
    .eq("user_id", userId)
    .or(`status.in.(queued,running),requested_at.gt."${recentSince}"`)
    .order("requested_at", { ascending: false })
    .limit(1);
  if (active && active.length > 0) {
    const run = active[0];
    const busy = run.status === "queued" || run.status === "running";
    return reply(409, {
      error: busy ? "A crawl is already running." : `A crawl ran in the last ${MIN_MINUTES_BETWEEN_RUNS} minutes. Try again shortly.`,
      run_id: run.id,
    });
  }

  const { data: created, error: insertError } = await admin
    .from("crawl_runs")
    .insert({ user_id: userId, trigger: "manual", status: "queued" })
    .select("id")
    .single();
  if (insertError || !created) return reply(500, { error: insertError?.message ?? "Could not create the run." });

  const dispatch = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "job-tracker-trigger",
    },
    body: JSON.stringify({ ref, inputs: { run_id: created.id, ...(days === undefined ? {} : { days: String(days) }) } }),
  });

  if (!dispatch.ok) {
    const detail = (await dispatch.text()).slice(0, 300);
    telemetry.log("error", `GitHub dispatch failed (${dispatch.status}): ${detail}`, { event: "dispatch", outcome: "failed", run_id: created.id, "http.response.status_code": dispatch.status });
    await admin
      .from("crawl_runs")
      .update({ status: "failed", finished_at: new Date().toISOString(), errors: { run: `GitHub dispatch failed (${dispatch.status}): ${detail}` } })
      .eq("id", created.id);
    return reply(502, { error: `GitHub refused the dispatch (${dispatch.status}).`, run_id: created.id });
  }

  telemetry.log("info", `crawl ${created.id} queued`, { event: "dispatch", outcome: "queued", run_id: created.id, days });
  return reply(202, { run_id: created.id, status: "queued" });
}));
