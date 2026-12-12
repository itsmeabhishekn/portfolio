import * as cheerio from "cheerio";
import { isRelevantTitle } from "../core/relevance.ts";
import { isFresh, toDay } from "../parse/dates.ts";
import { parseExperience } from "../parse/experience.ts";
import { extractEmails, htmlToText, findLinkedinCompany, withContacts } from "../parse/html.ts";
import { detectWorkMode, placesIn } from "../parse/location.ts";
import type { CrawlContext, RawJob, SourceAdapter } from "../types.ts";

const BASE = "https://technopark.in";
const MAX_PAGES = 3;
const MAX_DETAILS = 30;

type ListItem = {
  id: number;
  job_title: string;
  posted_date?: string;
  closing_date?: string;
  is_walk_in?: number;
  company?: { company?: string };
};

type ListResponse = { data?: ListItem[]; current_page?: number; last_page?: number };

type DetailCompany = {
  company?: string;
  website?: string | null;
  email?: string | null;
  address?: string | null;
  type?: string | null;
  category?: string | null;
};

type Detail = {
  id: number;
  job_title: string;
  contact_email?: string | null;
  job_description?: string | null;
  preferred_skills?: string | null;
  posted_date?: string | null;
  closing_date?: string | null;
  is_walk_in?: number;
  walk_in_address_content?: string | null;
  company?: DetailCompany;
};

export function technoparkJobUrl(id: number): string {
  return `${BASE}/job-details/${id}`;
}

export function parseTechnoparkList(data: ListResponse): RawJob[] {
  return (data.data ?? []).map((item) => ({
    source: "technopark",
    sourceUrl: technoparkJobUrl(item.id),
    applyUrl: technoparkJobUrl(item.id),
    title: item.job_title.trim(),
    company: item.company?.company?.trim() ?? "Unknown company",
    location: "Technopark, Trivandrum",
    postedDate: toDay(item.posted_date),
    deadline: toDay(item.closing_date),
  }));
}

/** The detail page is an Inertia app: the job is JSON in the data-page attribute. */
export function parseTechnoparkDetail(html: string): Detail | null {
  const raw = cheerio.load(html)("[data-page]").first().attr("data-page");
  if (!raw) return null;
  try {
    const page = JSON.parse(raw) as { props?: { jobListing?: Detail } };
    return page.props?.jobListing ?? null;
  } catch {
    return null;
  }
}

export function technoparkDetailToJob(detail: Detail, base: RawJob): RawJob {
  const descriptionHtml = [detail.job_description, detail.preferred_skills && `<p>Preferred skills</p>${detail.preferred_skills}`]
    .filter(Boolean)
    .join("\n");
  const description = htmlToText(descriptionHtml);
  const exp = parseExperience(base.title, description);
  const company = detail.company;
  const address = company?.address ?? "";
  // Technopark also has Kollam and Kochi campuses; the address says which.
  const campus = placesIn(address).find((p) => p !== "kerala");
  const location =
    campus && campus !== "trivandrum"
      ? `Technopark, ${campus[0].toUpperCase()}${campus.slice(1)}`
      : "Technopark, Trivandrum";

  // Only addresses on the job post itself (not the park's company directory).
  const emails = extractEmails(`${detail.contact_email ?? ""} ${descriptionHtml}`);
  const email = emails[0];

  return {
    ...base,
    title: detail.job_title?.trim() || base.title,
    location,
    // Titles sometimes say "REMOTE"; Technopark jobs are on-site otherwise.
    workMode: detectWorkMode(base.title, description) === "unknown" ? "onsite" : detectWorkMode(base.title, description),
    description: withContacts(description, emails),
    experienceText: exp.text,
    expMin: exp.min,
    expMax: exp.max,
    postedDate: toDay(detail.posted_date) ?? base.postedDate,
    deadline: toDay(detail.closing_date) ?? base.deadline,
    companyHints: {
      website: company?.website || undefined,
      email: email || undefined,
      emailSource: email ? base.sourceUrl : undefined,
      industry: company?.category || company?.type || undefined,
      hq: address || undefined,
      linkedin: findLinkedinCompany(descriptionHtml),
    },
  };
}

export const technopark: SourceAdapter = {
  id: "technopark",
  label: "Technopark Trivandrum",
  async fetchJobs(ctx: CrawlContext) {
    const found = new Map<string, RawJob>();
    for (const term of ctx.profile.keywords) {
      for (let page = 1; page <= MAX_PAGES; page += 1) {
        const url = `${BASE}/api/paginated-jobs?page=${page}&search=${encodeURIComponent(term)}&type=`;
        const data = await ctx.http.json<ListResponse>(url);
        for (const job of parseTechnoparkList(data)) {
          if (!isFresh(job, ctx.since, ctx.today)) continue;
          if (!isRelevantTitle(job.title, ctx.profile)) continue;
          found.set(job.sourceUrl, job);
        }
        if (!data.last_page || page >= data.last_page) break;
      }
    }

    const jobs: RawJob[] = [];
    for (const job of [...found.values()].slice(0, MAX_DETAILS)) {
      try {
        const detail = parseTechnoparkDetail(await ctx.http.text(job.sourceUrl));
        jobs.push(detail ? technoparkDetailToJob(detail, job) : job);
      } catch (error) {
        ctx.log(`technopark: detail failed for ${job.sourceUrl}: ${(error as Error).message}`);
        jobs.push(job);
      }
    }
    return jobs;
  },
};
