import { isRelevantTitle } from "../core/relevance.ts";
import { isFresh } from "../parse/dates.ts";
import { extractJobPostings } from "../parse/html.ts";
import { jobPostingToRaw } from "../parse/jobposting.ts";
import { canonicalPlace, detectWorkMode, locationInfo } from "../parse/location.ts";
import type { CrawlContext, Profile, RawJob, SourceAdapter } from "../types.ts";

// Instahyre's public search API (the one its own search page calls).
// robots.txt allows everything. Its location filter is ignored, so we page
// through results per skill and keep only your locations.
// Moved from /api/v1/job_search (404 since Dec 2026); same response shape.
const API = "https://www.instahyre.com/api/v1/candidate_opportunities/job_search";
const PAGE_SIZE = 35;
const MAX_PAGES = 6;
const MAX_DETAILS = 100;

type Item = {
  id: number;
  title: string;
  locations?: string;
  keywords?: string[];
  public_url?: string;
  employer?: {
    company_name?: string;
    employee_count?: number;
    company_tagline?: string;
    instahyre_note_short?: string;
  };
};

type Response = { objects?: Item[]; meta?: { next?: string | null; total_count?: number } };

/** "Node.js" for keyword "node": Instahyre searches by skill names. */
export function instahyreSkills(profile: Profile): string[] {
  const fromCore = profile.core_skills.filter((s) => /node|nest|typescript/i.test(s));
  return fromCore.length > 0 ? fromCore : profile.core_skills.slice(0, 2);
}

export function itemLocationFits(item: Item, profile: Profile): boolean {
  const text = (item.locations ?? "").replace(/work from home/i, "Remote");
  const info = locationInfo(text);
  const wanted = new Set(profile.locations.map(canonicalPlace));
  return info.places.some((p) => wanted.has(p)) || (profile.remote_ok && info.remote);
}

export function instahyreItemToRaw(item: Item): RawJob {
  const location = (item.locations ?? "").replace(/work from home/gi, "Remote");
  const size = item.employer?.employee_count;
  return {
    source: "instahyre",
    sourceUrl: item.public_url ?? `https://www.instahyre.com/job-${item.id}/`,
    title: item.title.trim(),
    company: item.employer?.company_name?.trim() || "Unknown company",
    location,
    workMode: detectWorkMode(location),
    skills: item.keywords ?? [],
    companyHints: {
      size: size ? `${size} employees` : undefined,
      industry: item.employer?.company_tagline || undefined,
    },
  };
}

export const instahyre: SourceAdapter = {
  id: "instahyre",
  label: "Instahyre",
  async fetchJobs(ctx: CrawlContext) {
    const found = new Map<number, Item>();
    for (const skill of instahyreSkills(ctx.profile)) {
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const url = `${API}?skills=${encodeURIComponent(skill)}&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`;
        const data = await ctx.http.json<Response>(url);
        const items = data.objects ?? [];
        for (const item of items) {
          if (itemLocationFits(item, ctx.profile) && isRelevantTitle(item.title, ctx.profile)) {
            found.set(item.id, item);
          }
        }
        if (!data.meta?.next || items.length < PAGE_SIZE) break;
      }
    }
    ctx.log(`instahyre: ${found.size} jobs in your locations`);

    const jobs: RawJob[] = [];
    for (const item of [...found.values()].slice(0, MAX_DETAILS)) {
      const base = instahyreItemToRaw(item);
      try {
        const html = await ctx.http.text(base.sourceUrl);
        const ld = extractJobPostings(html)[0];
        const detailed = ld ? jobPostingToRaw(ld, "instahyre", base.sourceUrl, base.company) : null;
        const job: RawJob = detailed
          ? {
              ...detailed,
              // The API's location and skills are cleaner than the page's.
              location: base.location || detailed.location,
              workMode: base.workMode !== "unknown" ? base.workMode : detailed.workMode,
              skills: [...new Set([...(base.skills ?? []), ...(detailed.skills ?? [])])],
              companyHints: { ...detailed.companyHints, ...base.companyHints },
            }
          : base;
        if (isFresh(job, ctx.since, ctx.today)) jobs.push(job);
      } catch (error) {
        ctx.log(`instahyre: ${base.sourceUrl}: ${(error as Error).message}`);
      }
    }
    return jobs;
  },
};
