import { openNewestFirst } from "../core/newest-first.ts";
import { isRelevantTitle } from "../core/relevance.ts";
import { otherStack } from "../core/score.ts";
import { extractJobPostings } from "../parse/html.ts";
import { jobPostingToRaw } from "../parse/jobposting.ts";
import { canonicalPlace, detectWorkMode, locationInfo } from "../parse/location.ts";
import type { CrawlContext, Profile, RawJob, SourceAdapter } from "../types.ts";

// Instahyre's public search API (the one its own search page calls).
// robots.txt allows everything. Its location filter is ignored, so we page
// through results per skill and experience and keep only your locations.
// Moved from /api/v1/job_search (404 since Dec 2026); same response shape.
const API = "https://www.instahyre.com/api/v1/candidate_opportunities/job_search";
const PAGE_SIZE = 35;
// A safety stop: a search normally ends on its own after 10 to 30 pages.
const MAX_PAGES = 50;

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

/** The middle of your experience range: 3-6 searches jobs open to 4 and to 5 years. */
export function searchYears(profile: Pick<Profile, "exp_min" | "exp_max">): number[] {
  const middle = (profile.exp_min + profile.exp_max) / 2;
  return [...new Set([Math.floor(middle), Math.ceil(middle)])];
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
    const listUntil = (Date.now() + ctx.stopAt) / 2;
    const found = new Map<number, Item>();
    let outOfTime = false;
    for (const skill of instahyreSkills(ctx.profile)) {
      for (const years of searchYears(ctx.profile)) {
        for (let page = 0; page < MAX_PAGES && !outOfTime; page += 1) {
          const url = `${API}?skills=${encodeURIComponent(skill)}&years=${years}&limit=${PAGE_SIZE}&offset=${page * PAGE_SIZE}`;
          const data = await ctx.http.json<Response>(url);
          const items = data.objects ?? [];
          for (const item of items) {
            if (
              itemLocationFits(item, ctx.profile) &&
              isRelevantTitle(item.title, ctx.profile) &&
              !otherStack(item.title, ctx.profile)
            ) {
              found.set(item.id, item);
            }
          }
          // Leave at least half the time for the job pages.
          outOfTime = Date.now() > listUntil;
          if (!data.meta?.next || items.length < PAGE_SIZE) break;
        }
      }
    }
    if (outOfTime) ctx.warn("ran out of time while listing; some jobs were not looked at");

    // The search is sorted by relevance, but ids only go up: newest first.
    return openNewestFirst(
      [...found.values()].sort((a, b) => b.id - a.id),
      async (item) => {
        const base = instahyreItemToRaw(item);
        const ld = extractJobPostings(await ctx.http.text(base.sourceUrl))[0];
        const detailed = ld ? jobPostingToRaw(ld, "instahyre", base.sourceUrl, base.company) : null;
        if (!detailed) return base;
        return {
          ...detailed,
          // The API's location and skills are cleaner than the page's.
          location: base.location || detailed.location,
          workMode: base.workMode !== "unknown" ? base.workMode : detailed.workMode,
          skills: [...new Set([...(base.skills ?? []), ...(detailed.skills ?? [])])],
          companyHints: { ...detailed.companyHints, ...base.companyHints },
        };
      },
      ctx,
      "instahyre",
    );
  },
};
