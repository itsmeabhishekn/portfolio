import { matchesKeyword } from "../core/relevance.ts";
import { isFresh } from "../parse/dates.ts";
import { extractJobPostings } from "../parse/html.ts";
import { jobPostingToRaw } from "../parse/jobposting.ts";
import { canonicalPlace, locationInfo } from "../parse/location.ts";
import { extractSkills } from "../parse/skills.ts";
import type { CrawlContext, Profile, RawJob, SourceAdapter } from "../types.ts";
import { parseSitemap } from "./cutshort.ts";

// Shine's public job sitemaps (about 19 files of 10,000 URLs), then the
// JobPosting JSON-LD on each job page. robots.txt allows both.
const INDEX_URL = "https://www.shine.com/index-all-sitemap.xml";
const MAX_DETAILS = 100;

export function jobSitemaps(indexXml: string): string[] {
  return [...indexXml.matchAll(/<loc>\s*([^<\s]*\/all_jd[^<\s]*\.xml)\s*<\/loc>/g)].map((match) => match[1]);
}

const jobId = (url: string) => Number(url.match(/\/(\d+)\/?$/)?.[1] ?? 0);

/** ".../jobs/node-js-developer-bengaluru/acme/20195860" -> "node js developer bengaluru". */
export function shineSlugWords(url: string): string {
  return decodeURIComponent(url.split("/jobs/")[1]?.split("/")[0] ?? "").replace(/-/g, " ");
}

/**
 * Worth opening? Many slugs leave the city out. Those are opened only when they
 * name your main stack; with one of your cities in the slug, any keyword will do.
 */
export function shineSlugFits(url: string, profile: Profile): boolean {
  const words = shineSlugWords(url);
  if (!matchesKeyword(words, profile.keywords)) return false;
  const info = locationInfo(words);
  const wanted = new Set(profile.locations.map(canonicalPlace));
  if (info.places.some((place) => wanted.has(place)) || (profile.remote_ok && info.remote)) return true;
  if (info.places.length > 0) return false;
  const stack = new Set(profile.core_skills.slice(0, 3));
  return extractSkills(words).some((skill) => stack.has(skill)) || /\bmern\b/i.test(words);
}

export const shine: SourceAdapter = {
  id: "shine",
  label: "Shine",
  async fetchJobs(ctx: CrawlContext) {
    const sitemaps = jobSitemaps(await ctx.http.text(INDEX_URL));
    if (sitemaps.length === 0) throw new Error("no job sitemaps in the index");
    const urls = new Set<string>();
    for (const sitemap of sitemaps) {
      try {
        for (const entry of parseSitemap(await ctx.http.text(sitemap))) {
          if (entry.lastmod && entry.lastmod.slice(0, 10) < ctx.since) continue;
          if (shineSlugFits(entry.url, ctx.profile)) urls.add(entry.url);
        }
      } catch (error) {
        ctx.warn(`${sitemap}: ${(error as Error).message}`);
      }
    }
    // Ids only go up, so the highest are the newest posts.
    const candidates = [...urls].sort((a, b) => jobId(b) - jobId(a)).slice(0, MAX_DETAILS);
    ctx.log(`shine: opening ${candidates.length} of ${urls.size} matching pages`);

    const jobs: RawJob[] = [];
    for (const url of candidates) {
      try {
        const ld = extractJobPostings(await ctx.http.text(url))[0];
        const job = ld ? jobPostingToRaw(ld, "shine", url) : null;
        if (job && isFresh(job, ctx.since, ctx.today)) jobs.push(job);
      } catch (error) {
        ctx.log(`shine: ${url}: ${(error as Error).message}`);
      }
    }
    return jobs;
  },
};
