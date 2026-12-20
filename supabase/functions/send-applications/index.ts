// Sends the application emails you approved in the "Ready to send" tab of
// /job-tracker, through the Gmail API, one at a time.
//
// Called two ways:
//   1. Every 2 minutes by pg_cron (x-cron-secret header), while it is office
//      hours in India or Sydney. Sends at most one queued email, and only when
//      rules.ts allows it: jobs in Australia go out in Sydney's office hours.
//   2. By the board, signed in: {"test": {subject, body, resume}} sends that
//      email to your own address. Works while sending is switched off.
//
// Deploy with --no-verify-jwt: the cron job has no user token. Both callers are
// checked below.
//
// Secrets (scripts/gmail-auth.mjs creates the Gmail ones):
//   GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN  scope gmail.send only
//   GMAIL_ADDRESS     the account that sends
//   SITE_URL          optional, default https://abhishekn.dev; the resumes are read from it
//   ALLOWED_ORIGINS   shared with job-crawl-trigger

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { edgeTelemetry } from "../_shared/telemetry.ts";
import { type Attempt, DAILY_LIMIT, holdReason, rawMessage, regionOf, SAME_ADDRESS_DAYS, STUCK_MINUTES } from "./rules.ts";

const FROM_NAME = "Abhishek N";
const RESUMES: Record<string, string> = {
  backend: "Abhishek_N_Backend.pdf",
  full_stack: "Abhishek_N_Full_Stack.pdf",
};

type Content = { subject: string; body: string; resume: string };
type JobRef = { status: string; location: string | null } | null;
type QueuedEmail = Content & { id: string; user_id: string; job_id: string | null; to_email: string; job: JobRef };

const telemetry = edgeTelemetry("send-applications");

/**
 * What a cron call did, for Grafana: "failed" and "switched_off" are the ones
 * that need you (the alert fires on them); the rest are normal.
 */
function outcomeOf(result: string): { outcome: string; level: "info" | "error" } {
  if (result.startsWith("sent ")) return { outcome: "sent", level: "info" };
  if (result.startsWith("failed: ")) return { outcome: "failed", level: "error" };
  if (result.startsWith("sending switched off")) return { outcome: "switched_off", level: "error" };
  if (result === "nothing queued" || result === "sending is off") return { outcome: "idle", level: "info" };
  if (result === "already taken") return { outcome: "already_taken", level: "info" };
  return { outcome: "held", level: "info" };
}

/** Nothing reached Gmail, so trying again later is safe. */
class NotSentError extends Error {}

function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = (Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map((o) => o.trim()).filter(Boolean);
  return {
    "Access-Control-Allow-Origin": allowed.length === 0 ? "*" : origin && allowed.includes(origin) ? origin : allowed[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

function secret(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new NotSentError(`${name} is not set on the function.`);
  return value;
}

async function accessToken(): Promise<string> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: secret("GMAIL_CLIENT_ID"),
      client_secret: secret("GMAIL_CLIENT_SECRET"),
      refresh_token: secret("GMAIL_REFRESH_TOKEN"),
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new NotSentError(
      data.error === "invalid_grant"
        ? "Google no longer accepts the saved sign-in. Run scripts/gmail-auth.mjs again."
        : `Google sign-in failed (${res.status} ${data.error ?? ""}).`,
    );
  }
  return data.access_token;
}

async function resumeFile(resume: string): Promise<{ name: string; bytes: Uint8Array }> {
  const name = RESUMES[resume];
  if (!name) throw new NotSentError(`Unknown resume: ${resume}`);
  const res = await fetch(`${Deno.env.get("SITE_URL") ?? "https://abhishekn.dev"}/${name}`, { signal: AbortSignal.timeout(15_000) });
  const bytes = new Uint8Array(await res.arrayBuffer());
  // A missing file can come back as an HTML page: never attach that.
  if (!res.ok || new TextDecoder().decode(bytes.subarray(0, 5)) !== "%PDF-") {
    throw new NotSentError(`Could not read ${name} from the site (${res.status}). Deploy the site with the resumes first.`);
  }
  return { name, bytes };
}

/** Everything that can fail before Gmail is asked to send. */
async function prepare(to: string, content: Content) {
  try {
    const [token, attachment] = await Promise.all([accessToken(), resumeFile(content.resume)]);
    const raw = rawMessage({ fromName: FROM_NAME, from: secret("GMAIL_ADDRESS"), to, subject: content.subject, body: content.body, attachment });
    return { token, raw };
  } catch (error) {
    throw error instanceof NotSentError ? error : new NotSentError((error as Error).message);
  }
}

async function send({ token, raw }: { token: string; raw: string }): Promise<void> {
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(`Gmail refused it (${res.status}): ${data.error?.message ?? "no details"}`.slice(0, 300));
  }
}

const now = () => new Date().toISOString();

/** Sends at most one email; returns what happened, for the function log. */
async function sendNext(db: SupabaseClient): Promise<string> {
  const check = <T>({ data, error }: { data: T; error: { message: string } | null }): T => {
    if (error) throw new Error(error.message);
    return data;
  };
  const fail = async (id: string, error: string) => {
    check(await db.from("application_emails").update({ status: "failed", error }).eq("id", id).select("id"));
    return `failed: ${error}`;
  };

  check(
    await db
      .from("application_emails")
      .update({ status: "failed", error: "No answer from Gmail. It may have been sent: check your Sent folder before you try again." })
      .eq("status", "sending")
      .lt("sending_at", new Date(Date.now() - STUCK_MINUTES * 60_000).toISOString())
      .select("id"),
  );

  const senders = check(await db.from("job_profile").select("user_id").eq("email_sending", true)) as { user_id: string }[];
  if (senders.length === 0) return "sending is off";
  // One owner per project (the allowlist), and one Gmail account.
  const userId = senders[0].user_id;

  // Both regions, newest first: enough to count each region's day.
  const attempts = (
    check(
      await db
        .from("application_emails")
        .select("id, sending_at, job:jobs(location)")
        .eq("user_id", userId)
        .not("sending_at", "is", null)
        .order("sending_at", { ascending: false })
        .limit(DAILY_LIMIT * 3),
    // job_id points at one job, so the embed is an object, not a list.
    ) as unknown as { id: string; sending_at: string; job: { location: string | null } | null }[]
  ).map((row): Attempt => ({ id: row.id, at: row.sending_at, region: regionOf(row.job?.location) }));

  const queued = check(
    await db
      .from("application_emails")
      .select("id, user_id, job_id, to_email, subject, body, resume, job:jobs(status, location)")
      .eq("user_id", userId)
      .eq("status", "queued")
      .order("queued_at")
      .limit(100),
  ) as unknown as QueuedEmail[];
  if (queued.length === 0) return "nothing queued";

  // The oldest approval whose region is in office hours. A Sydney email waits
  // for Sydney's morning even when India's day is open, and the other way round.
  const checkedAt = new Date();
  const holds: string[] = [];
  const email = queued.find((row) => {
    const hold = holdReason(checkedAt, regionOf(row.job?.location), attempts);
    if (hold && !holds.includes(hold)) holds.push(hold);
    return hold === null;
  });
  if (!email) return holds.join("; ");

  const job = email.job;
  if (!job) return fail(email.id, "Not sent: the job is no longer on the board.");
  if (job.status !== "new" && job.status !== "shortlisted") {
    return fail(email.id, "Not sent: the job had already left New and Shortlisted.");
  }

  const recent = check(
    await db
      .from("application_emails")
      .select("id")
      .eq("user_id", userId)
      .eq("status", "sent")
      .ilike("to_email", email.to_email.replace(/[\\%_]/g, "\\$&"))
      .gte("sent_at", new Date(Date.now() - SAME_ADDRESS_DAYS * 86_400_000).toISOString())
      .limit(1),
  ) as { id: string }[];
  if (recent.length > 0) return fail(email.id, `Not sent: you already emailed ${email.to_email} in the last ${SAME_ADDRESS_DAYS} days.`);

  let ready;
  try {
    ready = await prepare(email.to_email, email);
  } catch (error) {
    // A setup problem would hit every email in turn. Stop and say why; the
    // queue stays as it is.
    const message = (error as Error).message;
    check(await db.from("job_profile").update({ email_sending: false }).eq("user_id", userId).select("user_id"));
    check(await db.from("application_emails").update({ error: message }).eq("id", email.id).eq("status", "queued").select("id"));
    return `sending switched off: ${message}`;
  }

  // Claim it. If you cancelled it or another call took it, no row comes back.
  const claimed = check(
    await db
      .from("application_emails")
      .update({ status: "sending", sending_at: now(), error: null })
      .eq("id", email.id)
      .eq("status", "queued")
      .select("id"),
  ) as { id: string }[];
  if (claimed.length === 0) return "already taken";

  try {
    await send(ready);
  } catch (error) {
    const message = (error as Error).message;
    return fail(
      email.id,
      message.startsWith("Gmail refused") ? message : `${message}. It may have been sent: check your Sent folder before you try again.`,
    );
  }
  // A trigger moves the job to Applied.
  check(await db.from("application_emails").update({ status: "sent", sent_at: now() }).eq("id", email.id).select("id"));
  return `sent ${email.id}`;
}

Deno.serve(telemetry.serve(async (req) => {
  const cors = corsHeaders(req.headers.get("Origin"));
  const reply = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "POST only" });

  const url = Deno.env.get("SUPABASE_URL")!;
  const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  const cronSecret = req.headers.get("x-cron-secret");
  if (cronSecret) {
    const { data: isCron } = await db.rpc("jt_is_email_cron", { secret: cronSecret });
    if (isCron !== true) return reply(403, { error: "Wrong cron secret." });
    try {
      const result = await sendNext(db);
      const { outcome, level } = outcomeOf(result);
      telemetry.log(level, result, { event: "send_attempt", outcome });
      return reply(200, { result });
    } catch (error) {
      telemetry.log("error", `send-applications crashed: ${(error as Error).message}`, { event: "send_attempt", outcome: "crashed" });
      return reply(500, { error: (error as Error).message });
    }
  }

  const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: userData, error: userError } = await asUser.auth.getUser();
  if (userError || !userData.user) return reply(401, { error: "Sign in first." });
  const { data: allowed } = await asUser.rpc("jt_is_allowed");
  if (allowed !== true) return reply(403, { error: "This account is not on the allowlist." });

  const test = (await req.json().catch(() => null))?.test;
  if (typeof test?.subject !== "string" || typeof test?.body !== "string" || typeof test?.resume !== "string") {
    return reply(400, { error: "Send {test: {subject, body, resume}}." });
  }
  try {
    const address = secret("GMAIL_ADDRESS");
    await send(await prepare(address, { ...test, subject: `[Test] ${test.subject}` }));
    telemetry.log("info", "test email sent", { event: "test_email", outcome: "sent" });
    return reply(200, { sent_to: address });
  } catch (error) {
    telemetry.log("warn", `test email failed: ${(error as Error).message}`, { event: "test_email", outcome: "failed" });
    return reply(502, { error: (error as Error).message });
  }
}));
