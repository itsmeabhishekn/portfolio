import * as cheerio from "cheerio";
import { isRelevantTitle } from "../core/relevance.ts";
import { toDay, isFresh } from "../parse/dates.ts";
import { parseExperience } from "../parse/experience.ts";
import { extractEmails, htmlToText, decodeEntities, squash, withContacts } from "../parse/html.ts";
import { detectWorkMode } from "../parse/location.ts";
import type { CrawlContext, RawJob, SourceAdapter } from "../types.ts";

// Moved from /companies/job-listing (404 since Dec 2026); same JSON response.
const LIST_URL = "https://infopark.in/companies-job";
const MAX_PAGES = 3;
const MAX_DETAILS = 30;

/** Cards from the listing HTML (the page and its JSON search response share it). */
export function parseInfoparkListing(html: string): RawJob[] {
  const $ = cheerio.load(html);
  const jobs: RawJob[] = [];
  $(".job-area").each((_, el) => {
    const card = $(el);
    const title = squash(card.find(".comp-name").first().text());
    const company = squash(card.find(".job-comp-name").first().text());
    const href = card.find("a.job-apply").attr("href");
    if (!title || !company || !href) return;

    const location = squash(card.find("ul.job-dtl").first().find("span").first().text());
    const meta = card
      .find("ul.job-meta-row li span")
      .map((__, span) => squash($(span).text()))
      .get()
      .filter(Boolean);
    const dates = card.find(".job-des span").map((__, span) => squash($(span).text())).get();
    const created = dates.find((d) => /created date/i.test(d))?.replace(/.*:\s*/, "");
    const end = dates.find((d) => /end date/i.test(d))?.replace(/.*:\s*/, "");
    const experienceText = meta.find((m) => /year|fresher|month/i.test(m));
    const exp = parseExperience(experienceText, title);

    jobs.push({
      source: "infopark",
      sourceUrl: href,
      applyUrl: href,
      title,
      company,
      location: location || "Infopark Kochi",
      workMode: detectWorkMode(meta.join(" ")),
      experienceText: exp.text || experienceText,
      expMin: exp.min,
      expMax: exp.max,
      postedDate: toDay(created),
      deadline: toDay(end),
    });
  });
  return jobs;
}

/** Detail page: the description is HTML escaped inside HTML; emails are mailto links. */
export function parseInfoparkDetail(html: string, url: string): Partial<RawJob> {
  const $ = cheerio.load(html);
  const escaped = $(".job-description").first().text();
  const description = htmlToText(decodeEntities(escaped)) || htmlToText(escaped);
  const applyBox = $(".apply-box").html() ?? "";
  // Only the job's own block: the footer carries Infopark's office address.
  const emails = extractEmails(applyBox);
  const exp = parseExperience(description);
  return {
    description: withContacts(description, emails),
    ...(exp.min !== null ? { expMin: exp.min, expMax: exp.max, experienceText: exp.text } : {}),
    companyHints: emails[0] ? { email: emails[0], emailSource: url } : undefined,
  };
}

export const infopark: SourceAdapter = {
  id: "infopark",
  label: "Infopark Kochi",
  async fetchJobs(ctx: CrawlContext) {
    const found = new Map<string, RawJob>();
    for (const term of ctx.profile.keywords) {
      for (let page = 1; page <= MAX_PAGES; page += 1) {
        const url = `${LIST_URL}?search=${encodeURIComponent(term)}&page=${page}`;
        // The site's own search asks for JSON with the cards' HTML inside.
        const data = await ctx.http.json<{ all_jobs?: string }>(url, {
          headers: { "X-Requested-With": "XMLHttpRequest" },
        });
        const cards = parseInfoparkListing(data.all_jobs ?? "");
        if (cards.length === 0) break;
        for (const job of cards) {
          if (!isFresh(job, ctx.since, ctx.today)) continue;
          if (!isRelevantTitle(job.title, ctx.profile)) continue;
          found.set(job.sourceUrl, job);
        }
        // Results are newest first: stop once a whole page is older than the window.
        if (cards.every((job) => job.postedDate && job.postedDate < ctx.since)) break;
      }
    }

    const jobs = [...found.values()];
    for (const job of jobs.slice(0, MAX_DETAILS)) {
      try {
        Object.assign(job, parseInfoparkDetail(await ctx.http.text(job.sourceUrl), job.sourceUrl));
      } catch (error) {
        ctx.log(`infopark: detail failed for ${job.sourceUrl}: ${(error as Error).message}`);
      }
    }
    return jobs;
  },
};
