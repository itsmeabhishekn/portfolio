import * as cheerio from "cheerio";
import { isRelevant, isRelevantTitle, matchesKeyword } from "../core/relevance.ts";
import { isFresh } from "../parse/dates.ts";
import { parseExperience } from "../parse/experience.ts";
import { absolute, extractEmails, extractJobPostings, findLinkedinCompany, htmlToText, squash, withContacts } from "../parse/html.ts";
import { jobPostingToRaw } from "../parse/jobposting.ts";
import { detectWorkMode } from "../parse/location.ts";
import { describeError } from "../errors.ts";
import type { AtsKind, CrawlContext, Profile, RawJob, SourceAdapter, WatchlistEntry } from "../types.ts";
import { fetchAtsBoard } from "./ats.ts";

const MAX_LINKS_PER_COMPANY = 8;

/** A careers page that embeds or links a Greenhouse/Lever/Ashby board. */
export function detectAtsBoard(html: string): { kind: AtsKind; slug: string } | null {
  const patterns: [AtsKind, RegExp][] = [
    ["greenhouse", /(?:boards|job-boards)\.greenhouse\.io\/(?:embed\/job_board\?for=)?([A-Za-z0-9_-]+)/],
    ["greenhouse", /boards-api\.greenhouse\.io\/v1\/boards\/([A-Za-z0-9_-]+)/],
    ["lever", /jobs\.lever\.co\/([A-Za-z0-9_-]+)/],
    ["ashby", /jobs\.ashbyhq\.com\/([A-Za-z0-9_.-]+)/],
  ];
  for (const [kind, re] of patterns) {
    const match = html.match(re);
    if (match && !["embed", "v1"].includes(match[1])) return { kind, slug: match[1] };
  }
  return null;
}

export type JobLink = { title: string; url: string };

/** Links on a careers page whose text looks like one of your job titles. */
export function findJobLinks(html: string, pageUrl: string, profile: Profile): JobLink[] {
  const $ = cheerio.load(html);
  const links = new Map<string, JobLink>();
  $("a[href]").each((_, el) => {
    const title = squash($(el).text());
    if (title.length < 6 || title.length > 120) return;
    if (!matchesKeyword(title, profile.keywords) && !isRelevantTitle(title, profile)) return;
    if (!/(developer|engineer|programmer|architect|lead|sde|stack)/i.test(title)) return;
    const url = absolute($(el).attr("href"), pageUrl);
    if (!url || url.startsWith("mailto:") || url === pageUrl) return;
    links.set(url, { title, url });
  });
  return [...links.values()];
}

async function crawlCareersPage(entry: WatchlistEntry, ctx: CrawlContext): Promise<RawJob[]> {
  const pageUrl = entry.careers_url!;
  const html = await ctx.http.text(pageUrl);

  const board = detectAtsBoard(html);
  if (board) {
    ctx.log(`careers: ${entry.name} uses ${board.kind} (${board.slug})`);
    return fetchAtsBoard(board.kind, { name: entry.name, slug: board.slug }, ctx);
  }

  const pageEmails = extractEmails(html);
  const hints = {
    careersPage: pageUrl,
    website: new URL(pageUrl).origin,
    linkedin: findLinkedinCompany(html),
    email: pageEmails[0],
    emailSource: pageEmails[0] ? pageUrl : undefined,
  };

  const fromLd = extractJobPostings(html)
    .map((ld) => jobPostingToRaw(ld, "careers", pageUrl, entry.name))
    .filter((job): job is RawJob => job !== null);
  if (fromLd.length > 0) return fromLd.map((job) => ({ ...job, company: entry.name, companyHints: { ...hints, ...job.companyHints } }));

  const jobs: RawJob[] = [];
  for (const link of findJobLinks(html, pageUrl, ctx.profile).slice(0, MAX_LINKS_PER_COMPANY)) {
    let job: RawJob = { source: "careers", sourceUrl: link.url, applyUrl: link.url, title: link.title, company: entry.name, companyHints: hints };
    try {
      const detail = await ctx.http.text(link.url);
      const ld = extractJobPostings(detail)[0];
      const parsed = ld ? jobPostingToRaw(ld, "careers", link.url, entry.name) : null;
      if (parsed) {
        job = { ...parsed, company: entry.name, companyHints: { ...hints, ...parsed.companyHints } };
      } else {
        const $ = cheerio.load(detail);
        $("header, footer, nav, script, style").remove();
        const main = $("main").html() ?? $("body").html() ?? "";
        const description = htmlToText(main).slice(0, 8_000);
        const exp = parseExperience(link.title, description);
        const emails = extractEmails(detail);
        job = {
          ...job,
          description: withContacts(description, extractEmails(main)),
          workMode: detectWorkMode(description.slice(0, 1_500)),
          experienceText: exp.text,
          expMin: exp.min,
          expMax: exp.max,
          companyHints: emails[0] ? { ...hints, email: emails[0], emailSource: link.url } : hints,
        };
      }
    } catch (error) {
      ctx.log(`careers: ${link.url}: ${(error as Error).message}`);
    }
    jobs.push(job);
  }
  return jobs;
}

export const careers: SourceAdapter = {
  id: "careers",
  label: "Company careers pages",
  async fetchJobs(ctx) {
    const entries = ctx.profile.watchlist.filter((entry) => entry.careers_url && !entry.ats);
    const jobs: RawJob[] = [];
    const failures: string[] = [];
    for (const entry of entries) {
      try {
        const found = await crawlCareersPage(entry, ctx);
        jobs.push(...found.filter((job) => isFresh(job, ctx.since, ctx.today) && isRelevant(job, ctx.profile)));
      } catch (error) {
        const message = `${entry.name}: ${describeError(error)}`;
        failures.push(message);
        ctx.warn(message);
      }
    }
    if (entries.length > 0 && failures.length === entries.length) throw new Error(failures.join("; "));
    return jobs;
  },
};
