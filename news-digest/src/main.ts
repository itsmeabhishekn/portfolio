/**
 * Daily tech news digest: collect stories from free sources, rank them for a
 * backend developer, summarise them with Gemini (or fall back to the sources'
 * own excerpts), and save the day's digest for the public /news/ page.
 *
 *   npm run digest        (needs SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY; GEMINI_API_KEY optional)
 *   npm run digest:dry    (prints the digest; no writes; GEMINI_API_KEY optional)
 */
import { DEFAULT_GEMINI_MODEL, geminiJson } from "./gemini.ts";
import { createFetcher, describeError } from "./http.ts";
import { pick } from "./rank.ts";
import { collect } from "./sources/index.ts";
import { createServiceClient, digestExists, saveDigest } from "./store.ts";
import { applyDigestReply, DIGEST_SYSTEM, digestPrompt, plainItem, plainTldr } from "./summarize.ts";
import type { Digest } from "./types.ts";

const log = (message: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${message}`);

/** Calendar day in India, YYYY-MM-DD. The digest is "today" for its reader. */
export function istDay(now = new Date()): string {
  return new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
}

async function main() {
  const dryRun = process.env.DRY_RUN === "1";
  const day = process.env.DIGEST_DAY?.trim() || istDay();
  const lookbackHours = Number(process.env.LOOKBACK_HOURS) || 30;
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;

  const db = dryRun
    ? null
    : createServiceClient(required("SUPABASE_URL"), required("SUPABASE_SERVICE_ROLE_KEY"));

  if (db && process.env.SKIP_IF_EXISTS === "1" && (await digestExists(db, day))) {
    log(`Digest for ${day} already saved; nothing to do.`);
    return;
  }

  const since = new Date(Date.now() - lookbackHours * 3_600_000);
  log(`Collecting stories since ${since.toISOString()} for ${day}`);
  const { articles, report } = await collect(createFetcher(), since);
  for (const source of report) log(`  ${source.error ? "✗" : "✓"} ${source.name}: ${source.error ?? source.count}`);
  if (report.every((source) => source.error)) throw new Error("every source failed");

  const stories = pick(articles);
  log(`${articles.length} stories collected, ${stories.length} picked`);

  let digest: Digest = { day, tldr: plainTldr(stories), aiModel: null, items: stories.map(plainItem) };
  if (!apiKey) {
    log("GEMINI_API_KEY is not set: saving the digest without AI summaries.");
  } else if (stories.length) {
    try {
      const reply = await geminiJson({ apiKey, model }, DIGEST_SYSTEM, digestPrompt(stories, day));
      const applied = applyDigestReply(stories, reply);
      log(`${model} summarised ${applied.written} of ${stories.length} stories`);
      if (applied.written > 0) digest = { day, tldr: applied.tldr, aiModel: model, items: applied.items };
    } catch (error) {
      // Never lose the day over the AI step: the no-AI digest is saved instead.
      log(`Gemini failed, saving the digest without AI summaries: ${describeError(error)}`);
    }
  }

  if (!db) {
    console.log(JSON.stringify(digest, null, 2));
    return;
  }
  const saved = await saveDigest(db, digest, report);
  log(`Saved ${saved} stories for ${day}`);
}

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
