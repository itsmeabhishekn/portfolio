import { fitsProfileLocation, isRelevant } from "../core/relevance.ts";
import { isFresh, toDay } from "../parse/dates.ts";
import { parseExperience } from "../parse/experience.ts";
import { canonicalPlace } from "../parse/location.ts";
import { describeError } from "../errors.ts";
import type { CrawlContext, RawJob, SourceAdapter } from "../types.ts";

// Adzuna's job search API (developer.adzuna.com): Australian listings gathered
// from job boards, recruiters and company sites. Seek forbids automated access
// (robots.txt and a bot wall); this is the permitted way to see much the same
// market. Free key: ADZUNA_APP_ID and ADZUNA_APP_KEY. Without them the source
// is skipped.
//
// api.adzuna.com's robots.txt is for web crawlers; the API itself is made to be
// called with a key, so it is called directly, like the Tavily search.
const API = "https://api.adzuna.com/v1/api/jobs/au/search";
const PER_PAGE = 50;
const MAX_PAGES = 2;

/** Your Australian places, as Adzuna searches them, and how far around (km). */
const WHERE: Record<string, { where: string; km: number }> = {
  sydney: { where: "Sydney", km: 30 },
  // Takes in Lake Macquarie and Maitland.
  newcastle: { where: "Newcastle, New South Wales", km: 30 },
  "central coast": { where: "Gosford", km: 25 },
};

type Item = {
  id: string;
  title: string;
  description?: string;
  created?: string;
  redirect_url: string;
  company?: { display_name?: string };
  location?: { display_name?: string; area?: string[] };
  salary_min?: number;
  salary_max?: number;
  /** "1" when Adzuna guessed the salary rather than the advert stating it. */
  salary_is_predicted?: string | number;
  contract_time?: string;
};

const clean = (text: string) => text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

function location(item: Item): string {
  const name = item.location?.display_name?.trim() ?? "";
  const area = item.location?.area ?? [];
  // "Sydney, New South Wales" -> "Sydney, New South Wales, Australia"
  return /australia/i.test(name) || !name ? name || area.slice().reverse().join(", ") : `${name}, Australia`;
}

export function parseAdzuna(data: { results?: Item[] }): RawJob[] {
  return (data.results ?? []).flatMap((item) => {
    if (!item.title || !item.redirect_url) return [];
    const description = clean(item.description ?? "");
    const title = clean(item.title);
    const exp = parseExperience(title, description);
    const stated = String(item.salary_is_predicted ?? "0") !== "1";
    const pay = stated ? [item.salary_min, item.salary_max].filter((n): n is number => Boolean(n)).map((n) => Math.round(n / 1000)) : [];
    const where = location(item);
    return [
      {
        source: "adzuna",
        sourceUrl: item.redirect_url,
        applyUrl: item.redirect_url,
        title,
        company: clean(item.company?.display_name ?? "") || "Unknown company",
        location: where,
        workMode: /\bremote\b/i.test(`${title} ${where}`) ? ("remote" as const) : undefined,
        experienceText: exp.text,
        expMin: exp.min,
        expMax: exp.max,
        salary: pay.length > 0 ? `A$${[...new Set(pay)].join("-")}k` : undefined,
        postedDate: toDay(item.created),
        description,
      },
    ];
  });
}

/** Single words for what_or; phrases ("full stack") get their own search. */
export function searchTerms(keywords: string[]): { words: string; phrases: string[] } {
  const words = keywords.filter((k) => !/\s/.test(k.trim())).map((k) => k.trim().toLowerCase());
  const phrases = keywords.filter((k) => /\s/.test(k.trim())).map((k) => k.trim().toLowerCase());
  return { words: [...new Set(words)].join(" "), phrases: [...new Set(phrases)] };
}

const daysBetween = (from: string, to: string) => Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000));

export const adzuna: SourceAdapter = {
  id: "adzuna",
  label: "Adzuna (Australia)",
  async fetchJobs(ctx: CrawlContext) {
    const appId = process.env.ADZUNA_APP_ID;
    const appKey = process.env.ADZUNA_APP_KEY;
    const places = [...new Set(ctx.profile.locations.map(canonicalPlace))].flatMap((place) => (WHERE[place] ? [WHERE[place]] : []));
    if (places.length === 0) return [];
    if (!appId || !appKey) {
      ctx.warn("skipped: ADZUNA_APP_ID and ADZUNA_APP_KEY are not set");
      return [];
    }

    const { words, phrases } = searchTerms(ctx.profile.keywords);
    const searches: Record<string, string>[] = [
      ...(words ? [{ what_or: words }] : []),
      ...phrases.map((phrase) => ({ what_phrase: phrase })),
    ];
    const found = new Map<string, RawJob>();
    const failures: string[] = [];
    let calls = 0;
    for (const place of places) {
      for (const search of searches) {
        for (let page = 1; page <= MAX_PAGES; page += 1) {
          if (Date.now() > ctx.stopAt) return finish();
          calls += 1;
          const params = new URLSearchParams({
            app_id: appId,
            app_key: appKey,
            results_per_page: String(PER_PAGE),
            where: place.where,
            distance: String(place.km),
            max_days_old: String(daysBetween(ctx.since, ctx.today)),
            sort_by: "date",
            ...search,
          });
          try {
            const res = await fetch(`${API}/${page}?${params}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = (await res.json()) as { results?: Item[] };
            for (const job of parseAdzuna(data)) found.set(job.sourceUrl, job);
            if ((data.results?.length ?? 0) < PER_PAGE) break;
          } catch (error) {
            // Never put the key in a log: the message has only the place and search.
            failures.push(`${place.where} ${Object.values(search)[0]}: ${describeError(error)}`);
            ctx.warn(failures[failures.length - 1]);
            break;
          }
        }
      }
    }
    if (failures.length > 0 && failures.length === calls) throw new Error(failures.join("; "));
    return finish();

    function finish() {
      return [...found.values()].filter(
        (job) =>
          isFresh(job, ctx.since, ctx.today) &&
          fitsProfileLocation(job.location, job.workMode, ctx.profile) &&
          isRelevant(job, ctx.profile),
      );
    }
  },
};
