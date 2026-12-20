// Daily numbers for the Habit Logs iPhone widget (ios-widget/widget.js).
//
// The widget never signs in. It asks for a code and a secret here, and the owner
// approves that code at /htracker/ while signed in (widget_device_approve in the
// database). From then on the secret reads a few numbers and nothing else: no
// habit names, and no way to change a habit.
//
// Deploy with --no-verify-jwt: the widget has no user token.
//   npx supabase functions deploy habit-widget --no-verify-jwt
//
// GET ?offset=330 (the device's minutes ahead of UTC), with the secret in the
//   x-widget-secret header. Answers 200 with {"state": "unknown"} for a secret
//   that is missing or removed: iOS refuses a widget whose requests fail.
// POST {"action": "start", "name": "iPhone widget"}
//   Creates the waiting device and returns its code and secret.
//
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.

import { createClient } from "@supabase/supabase-js";
import { edgeTelemetry } from "../_shared/telemetry.ts";
import { dayKey } from "@htracker/lib/dates";
import { fetchBoard } from "@htracker/lib/load";
import { daySummary } from "@htracker/lib/stats";

const CODE_MINUTES = 10;
/** Anyone can ask for a code, so only so many may wait at once. */
const MAX_WAITING = 30;
/** No 0/O, 1/I/L: the code may be typed by hand. */
const CODE_LETTERS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LENGTH = 6;

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

async function hash(secret: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** 256 random bits. Made here because a widget has no safe random source. */
function newSecret(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function newCode(): string {
  let code = "";
  while (code.length < CODE_LENGTH) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    // Bytes past the last full run of letters would favour the first ones.
    if (byte < 256 - (256 % CODE_LETTERS.length)) code += CODE_LETTERS[byte % CODE_LETTERS.length];
  }
  return code;
}

async function start(rawName: unknown) {
  const name = (typeof rawName === "string" ? rawName.trim().slice(0, 60) : "") || "iPhone widget";
  const now = new Date().toISOString();

  const { error: cleanError } = await db
    .from("widget_devices")
    .delete()
    .is("user_id", null)
    .lt("code_expires_at", now);
  if (cleanError) throw cleanError;

  const { count, error: countError } = await db
    .from("widget_devices")
    .select("id", { count: "exact", head: true })
    .is("user_id", null);
  if (countError) throw countError;
  if ((count ?? 0) >= MAX_WAITING) return reply(429, { error: "Too many requests. Try again in a few minutes." });

  const code = newCode();
  const secret = newSecret();
  const { error } = await db.from("widget_devices").insert({
    name,
    secret_hash: await hash(secret),
    code,
    code_expires_at: new Date(Date.now() + CODE_MINUTES * 60_000).toISOString(),
  });
  if (error) throw error;
  return reply(200, { code, secret, minutes: CODE_MINUTES });
}

async function summary(secret: string, rawOffset: number) {
  if (!secret || secret.length > 200) return reply(200, { state: "unknown" });
  const { data: device, error } = await db
    .from("widget_devices")
    .select("id, user_id, code_expires_at")
    .eq("secret_hash", await hash(secret))
    .maybeSingle();
  if (error) throw error;
  if (!device) return reply(200, { state: "unknown" });
  if (!device.user_id) {
    return reply(200, { state: Date.parse(device.code_expires_at) > Date.now() ? "waiting" : "unknown" });
  }

  // The day rules read local time and this runs in UTC, so times are moved by
  // the device's offset: its midnight is midnight here.
  const offset = Number.isInteger(rawOffset) && Math.abs(rawOffset) <= 14 * 60 ? rawOffset : 0;
  const local = (time: number) => new Date(time + offset * 60_000);
  const today = dayKey(local(Date.now()));

  const board = await fetchBoard(db, device.user_id, today);
  if (board.error) throw new Error(board.error);
  const habits = board.habits.map((habit) => ({
    ...habit,
    created_at: local(Date.parse(habit.created_at)).toISOString(),
  }));

  const { error: seenError } = await db
    .from("widget_devices")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("id", device.id);
  if (seenError) telemetry.log("warn", `could not record last_seen: ${seenError.message}`, { event: "last_seen" });

  return reply(200, { state: "ok", ...daySummary(habits, board.checkins, today, board.xp) });
}

const telemetry = edgeTelemetry("habit-widget");

Deno.serve(telemetry.serve(async (req) => {
  try {
    if (req.method === "GET") {
      const offset = Number(new URL(req.url).searchParams.get("offset"));
      return await summary(req.headers.get("x-widget-secret") ?? "", offset);
    }
    if (req.method !== "POST") return reply(405, { error: "GET or POST only" });
    const body = await req.json().catch(() => null);
    if (body?.action !== "start") return reply(400, { error: "Unknown action." });
    return await start(body.name);
  } catch (error) {
    // Details stay in the logs: anyone can call this.
    telemetry.log("error", `habit-widget failed: ${(error as Error)?.message ?? String(error)}`, { event: "unhandled_error" });
    return reply(500, { error: "Something went wrong. Try again shortly." });
  }
}));
