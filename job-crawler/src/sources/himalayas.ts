import { isRelevant, wantsAustralia } from "../core/relevance.ts";
import { isFresh, toDay } from "../parse/dates.ts";
import { parseExperience } from "../parse/experience.ts";
import { extractEmails, htmlToText, withContacts } from "../parse/html.ts";
import { describeError } from "../errors.ts";
import type { CrawlContext, RawJob, SourceAdapter } from "../types.ts";

// Himalayas' public search API: remote jobs open to India, and to Australia
// when your locations include a place there.
// robots.txt disallows `page=`, so each search reads its first page only (20
// jobs, newest first). Several narrow searches cover more than one broad one.
const API = "https://himalayas.app/jobs/api/search";

type Item = {
  title: string;
  companyName: string;
  description?: string;
  minSalary?: number | null;
  maxSalary?: number | null;
  currency?: string | null;
  salaryPeriod?: string | null;
  /** Countries allowed; empty means worldwide. */
  locationRestrictions?: string[];
  /** Epoch seconds. */
  pubDate?: number;
  expiryDate?: number;
  applicationLink?: string;
  guid: string;
};

const day = (seconds?: number) => (seconds ? toDay(seconds * 1000) : undefined);

/** Countries you can work in, by Himalayas' names. */
export function parseHimalayas(data: { jobs?: Item[] }, open: string[] = ["India"]): RawJob[] {
  return (data.jobs ?? []).flatMap((item) => {
    const countries = item.locationRestrictions ?? [];
    const yours = open.filter((country) => countries.includes(country));
    if (countries.length > 0 && yours.length === 0) return [];
    const html = item.description ?? "";
    const description = htmlToText(html);
    const emails = extractEmails(html);
    const exp = parseExperience(item.title, description);
    const pay = [item.minSalary, item.maxSalary].filter(Boolean).join("-");
    return [
      {
        source: "himalayas",
        sourceUrl: item.guid,
        applyUrl: item.applicationLink ?? item.guid,
        title: item.title.trim(),
        company: item.companyName.trim(),
        location: countries.length > 0 ? yours.map((country) => `Remote, ${country}`).join("; ") : "Remote, Worldwide",
        workMode: "remote" as const,
        experienceText: exp.text,
        expMin: exp.min,
        expMax: exp.max,
        salary: pay ? `${item.currency ?? ""} ${pay} ${item.salaryPeriod ?? ""}`.trim() : undefined,
        postedDate: day(item.pubDate),
        deadline: day(item.expiryDate),
        description: withContacts(description, emails),
        companyHints: emails[0] ? { email: emails[0], emailSource: item.guid } : undefined,
      },
    ];
  });
}

export const himalayas: SourceAdapter = {
  id: "himalayas",
  label: "Himalayas (remote)",
  async fetchJobs(ctx: CrawlContext) {
    if (!ctx.profile.remote_ok) return [];
    const countries: [code: string, name: string][] = [["IN", "India"]];
    if (wantsAustralia(ctx.profile)) countries.push(["AU", "Australia"]);
    const open = countries.map(([, name]) => name);
    const found = new Map<string, RawJob>();
    const failures: string[] = [];
    let searches = 0;
    for (const [code] of countries) {
      for (const keyword of ctx.profile.keywords) {
        searches += 1;
        try {
          const url = `${API}?q=${encodeURIComponent(keyword)}&country=${code}&sort=recent`;
          for (const job of parseHimalayas(await ctx.http.json(url), open)) found.set(job.sourceUrl, job);
        } catch (error) {
          failures.push(`"${keyword}" (${code}): ${describeError(error)}`);
          ctx.warn(failures[failures.length - 1]);
        }
      }
    }
    if (failures.length > 0 && failures.length === searches) throw new Error(failures.join("; "));
    return [...found.values()].filter((job) => isFresh(job, ctx.since, ctx.today) && isRelevant(job, ctx.profile));
  },
};
