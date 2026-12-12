import { openNewestFirst } from "../core/newest-first.ts";
import { matchesKeyword } from "../core/relevance.ts";
import { otherStack } from "../core/score.ts";
import { extractJobPostings } from "../parse/html.ts";
import { jobPostingToRaw } from "../parse/jobposting.ts";
import { canonicalPlace, locationInfo } from "../parse/location.ts";
import type { CrawlContext, Profile, SourceAdapter } from "../types.ts";

// Cutshort's public jobs sitemap. robots.txt allows /job/ pages (it blocks
// /view/j/, /vj/ and /apply/, which we never request).
const SITEMAP_URL = "https://cutshort.io/sitemap_jobs.xml";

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
    // The sitemap runs from newest to oldest. lastmod is no help: years-old
    // posts are touched every week.
    const urls = parseSitemap(xml)
      .filter((entry) => !entry.lastmod || entry.lastmod.slice(0, 10) >= ctx.since)
      .map((entry) => entry.url)
      .filter((url) => slugLooksRelevant(url, ctx.profile) && !otherStack(slugWords(url), ctx.profile));
    return openNewestFirst(
      urls,
      async (url) => {
        const ld = extractJobPostings(await ctx.http.text(url))[0];
        return ld ? jobPostingToRaw(ld, "cutshort", url) : null;
      },
      ctx,
      "cutshort",
    );
  },
};
