/**
 * Daily tech news digest: collect stories, model listings and prices from
 * free sources, shortlist them by keyword, let Gemini judge and summarise the
 * shortlist (only solid stories are kept), and save the day for /news/.
 * Without Gemini, a stricter keyword-only digest is saved instead.
 *
 *   npm run digest        (needs SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY; GEMINI_API_KEY optional)
 *   npm run digest:dry    (prints the digest; no writes; GEMINI_API_KEY optional)
 */
import { DEFAULT_GEMINI_MODEL, geminiJson } from "./gemini.ts";
import { createFetcher, describeError } from "./http.ts";
import { bigStories, pick } from "./rank.ts";
import { collect, type SourceReport } from "./sources/index.ts";
import { fetchCoins, fetchOpenRouter, fetchTrending, modelRadar } from "./sources/radar.ts";
import { createServiceClient, digestExists, previousRadar, saveDigest } from "./store.ts";
import { applyDigestReply, DIGEST_SYSTEM, digestPrompt, plainDigest, plainTldr } from "./summarize.ts";
import { istDay } from "./text.ts";
import type { Digest, Radar } from "./types.ts";

const log = (message: string) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${message}`);

/** A radar part that fails is reported and left empty; it never stops the digest. */
async function part<T>(name: string, report: SourceReport[], run: () => Promise<T>, empty: T): Promise<T> {
  try {
    const value = await run();
    report.push({ name, count: Array.isArray(value) ? value.length : 1 });
    return value;
  } catch (error) {
    report.push({ name, count: 0, error: describeError(error) });
    return empty;
  }
}

async function main() {
  const dryRun = process.env.DRY_RUN === "1";
  const day = process.env.DIGEST_DAY?.trim() || istDay();
  const lookbackHours = Number(process.env.LOOKBACK_HOURS) || 30;
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const now = new Date();

  const db = dryRun ? null : createServiceClient(required("SUPABASE_URL"), required("SUPABASE_SERVICE_ROLE_KEY"));

  if (db && process.env.SKIP_IF_EXISTS === "1" && (await digestExists(db, day))) {
    log(`Digest for ${day} already saved; nothing to do.`);
    return;
  }

  const http = createFetcher();
  const since = new Date(now.getTime() - lookbackHours * 3_600_000);
  log(`Collecting stories since ${since.toISOString()} for ${day}`);
  const [{ articles, report }, previous] = await Promise.all([
    collect(http, since),
    db ? previousRadar(db, day).catch(() => null) : Promise.resolve(null),
  ]);
  if (report.every((source) => source.error)) throw new Error("every source failed");

  const [openRouter, trending, market] = await Promise.all([
    part("OpenRouter models", report, () => fetchOpenRouter(http), []),
    part("Hugging Face trending", report, () => fetchTrending(http), []),
    part("CoinGecko prices", report, () => fetchCoins(http), []),
  ]);
  for (const source of report) log(`  ${source.error ? "✗" : "✓"} ${source.name}: ${source.error ?? source.count}`);

  const radar: Radar = { ...modelRadar(openRouter, now, previous), trending, market };
  const field = pick(articles);
  const talk = bigStories(articles, field);
  log(`${articles.length} stories collected: ${field.length} field and AI candidates, ${talk.length} big stories, ${radar.newModels.length} new models`);

  const plain = plainDigest(field, talk);
  let digest: Digest = { day, tldr: plainTldr(plain.items), aiModel: null, items: plain.items, radar, rejected: plain.rejected };

  if (!apiKey) {
    log("GEMINI_API_KEY is not set: saving the keyword-only digest.");
  } else if (field.length || talk.length) {
    const started = Date.now();
    const seconds = () => Math.round((Date.now() - started) / 1000);
    try {
      const reply = await geminiJson({ apiKey, model }, DIGEST_SYSTEM, digestPrompt(day, field, talk, radar.newModels, market));
      const judged = applyDigestReply(field, talk, radar.newModels.length, reply);
      const kept = (s: string) => judged.items.filter((i) => i.section === s).length;
      log(`${model} kept ${kept("field")} field, ${kept("ai")} AI and ${kept("talk")} talk stories in ${seconds()} s; left out ${judged.rejected.length}`);
      for (const [i, line] of judged.modelLines) radar.newModels[i]!.line = line;
      digest = { day, tldr: judged.tldr, aiModel: model, items: judged.items, radar, rejected: judged.rejected };
      report.push({ name: `Gemini ${model} (${seconds()} s)`, count: judged.written });
    } catch (error) {
      // Never lose the day over the AI step: the keyword-only digest is saved instead.
      log(`Gemini failed after ${seconds()} s, saving the keyword-only digest: ${describeError(error)}`);
      // Saved with the digest, so the reason can be read from the database, not only the Actions log.
      report.push({ name: `Gemini ${model} (${seconds()} s)`, count: 0, error: describeError(error) });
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
