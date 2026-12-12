import { matchesKeyword } from "../core/relevance.ts";
import { isFresh } from "../parse/dates.ts";
import { extractJobPostings } from "../parse/html.ts";
import { jobPostingToRaw } from "../parse/jobposting.ts";
import { canonicalPlace, locationInfo } from "../parse/location.ts";
import type { CrawlContext, Profile, RawJob, SourceAdapter } from "../types.ts";

// Cutshort's public jobs sitemap. robots.txt allows /job/ pages (it blocks
// /view/j/, /vj/ and /apply/, which we never request).
const SITEMAP_URL = "https://cutshort.io/sitemap_jobs.xml";
const MAX_DETAILS = 100;

export type SitemapEntry = { url: string; lastmod?: string };

export function parseSitemap(xml: string): SitemapEntry[] {
  const entries: SitemapEntry[] = [];
  for (const block of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = block[1].match(/<loc>\s*([^<\s]+)\s*<\/loc>/)?.[1];
    if (!loc) continue;
    const lastmod = block[1].match(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/)?.[1];
    entries.push({ url: loc, lastmod });
  }
  return entries;
}

/** "Software-Engineer-Node-js-TypeScript-Kochi-Cochin-StarApps-blzzq8eP" -> words. */
export function slugWords(url: string): string {
  const slug = decodeURIComponent(url.split("/job/")[1] ?? "");
  return slug.replace(/-[A-Za-z0-9]{8}$/, "").replace(/-/g, " ");
}

/** Slug names one of your keywords and one of your places (or remote). */
export function slugLooksRelevant(url: string, profile: Profile): boolean {
  const words = slugWords(url);
  if (!matchesKeyword(words, profile.keywords)) return false;
  const info = locationInfo(words);
  const wanted = new Set(profile.locations.map(canonicalPlace));
  return info.places.some((p) => wanted.has(p)) || (profile.remote_ok && info.remote);
}

export const cutshort: SourceAdapter = {
  id: "cutshort",
  label: "Cutshort",
  async fetchJobs(ctx: CrawlContext) {
    const xml = await ctx.http.text(SITEMAP_URL, { headers: { Accept: "application/xml" } });
    const candidates = parseSitemap(xml)
      .filter((entry) => !entry.lastmod || entry.lastmod.slice(0, 10) >= ctx.since)
      .filter((entry) => slugLooksRelevant(entry.url, ctx.profile))
      .sort((a, b) => (b.lastmod ?? "").localeCompare(a.lastmod ?? ""))
      .slice(0, MAX_DETAILS);
    ctx.log(`cutshort: ${candidates.length} candidate pages from the sitemap`);

    const jobs: RawJob[] = [];
    for (const { url } of candidates) {
      try {
        const html = await ctx.http.text(url);
        const ld = extractJobPostings(html)[0];
        const job = ld ? jobPostingToRaw(ld, "cutshort", url) : null;
        if (job && isFresh(job, ctx.since, ctx.today)) jobs.push(job);
      } catch (error) {
        ctx.log(`cutshort: ${url}: ${(error as Error).message}`);
      }
    }
    return jobs;
  },
};
