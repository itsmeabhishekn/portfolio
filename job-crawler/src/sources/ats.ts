import { fitsProfileLocation, isRelevant } from "../core/relevance.ts";
import { isFresh, toDay } from "../parse/dates.ts";
import { parseExperience } from "../parse/experience.ts";
import { decodeEntities, extractEmails, findLinkedinCompany, htmlToText, withContacts } from "../parse/html.ts";
import { detectWorkMode } from "../parse/location.ts";
import { describeError } from "../errors.ts";
import type { AtsKind, CrawlContext, RawJob, SourceAdapter, WatchlistEntry, WorkMode } from "../types.ts";

// Public job board APIs. No auth, made for exactly this use.
export const ATS_ENDPOINTS: Record<AtsKind, (slug: string) => string> = {
  greenhouse: (slug) => `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`,
  lever: (slug) => `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`,
  ashby: (slug) => `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`,
};

function finish(job: Omit<RawJob, "expMin" | "expMax" | "experienceText">, rawHtml: string): RawJob {
  const exp = parseExperience(job.title, job.description);
  const emails = extractEmails(rawHtml);
  return {
    ...job,
    description: withContacts(job.description ?? "", emails),
    experienceText: exp.text,
    expMin: exp.min,
    expMax: exp.max,
    companyHints: {
      ...job.companyHints,
      linkedin: findLinkedinCompany(rawHtml),
      email: emails[0],
      emailSource: emails[0] ? job.sourceUrl : undefined,
    },
  };
}

type GreenhouseJob = {
  title: string;
  absolute_url: string;
  location?: { name?: string };
  content?: string;
  first_published?: string;
  updated_at?: string;
  company_name?: string;
};

export function parseGreenhouse(data: { jobs?: GreenhouseJob[] }, company: string): RawJob[] {
  return (data.jobs ?? []).map((job) => {
    const html = decodeEntities(job.content ?? "");
    const description = htmlToText(html);
    const location = job.location?.name ?? "";
    return finish(
      {
        source: "greenhouse",
        sourceUrl: job.absolute_url,
        applyUrl: job.absolute_url,
        title: job.title.trim(),
        company: company || job.company_name || "Unknown company",
        location,
        workMode: detectWorkMode(location, job.title),
        postedDate: toDay(job.first_published ?? job.updated_at),
        description,
      },
      html,
    );
  });
}

type LeverJob = {
  text: string;
  hostedUrl: string;
  applyUrl?: string;
  createdAt?: number;
  workplaceType?: string;
  categories?: { location?: string; allLocations?: string[]; commitment?: string };
  descriptionPlain?: string;
  description?: string;
  lists?: { text: string; content: string }[];
  additionalPlain?: string;
  salaryRange?: { min?: number; max?: number; currency?: string; interval?: string };
};

const leverMode = (value?: string): WorkMode =>
  value === "remote" ? "remote" : value === "hybrid" ? "hybrid" : value === "onsite" ? "onsite" : "unknown";

export function parseLever(data: LeverJob[], company: string): RawJob[] {
  return (Array.isArray(data) ? data : []).map((job) => {
    const listsHtml = (job.lists ?? []).map((list) => `<p>${list.text}</p>${list.content}`).join("");
    const html = `${job.description ?? ""}${listsHtml}`;
    const description = [job.descriptionPlain, htmlToText(listsHtml), job.additionalPlain].filter(Boolean).join("\n\n");
    const locations = job.categories?.allLocations?.length ? job.categories.allLocations : [job.categories?.location ?? ""];
    const location = locations.filter(Boolean).join("; ");
    const mode = leverMode(job.workplaceType);
    const salary = job.salaryRange?.min
      ? `${job.salaryRange.currency ?? ""} ${job.salaryRange.min}-${job.salaryRange.max ?? ""} ${job.salaryRange.interval ?? ""}`.trim()
      : undefined;
    return finish(
      {
        source: "lever",
        sourceUrl: job.hostedUrl,
        applyUrl: job.applyUrl ?? job.hostedUrl,
        title: job.text.trim(),
        company,
        location: mode === "remote" && !/remote/i.test(location) ? `${location}; Remote`.replace(/^; /, "") : location,
        workMode: mode === "unknown" ? detectWorkMode(location, job.text) : mode,
        postedDate: toDay(job.createdAt),
        description,
        salary,
      },
      html,
    );
  });
}

type AshbyJob = {
  title: string;
  location?: string;
  secondaryLocations?: { location?: string }[];
  isRemote?: boolean;
  workplaceType?: string;
  publishedAt?: string;
  jobUrl: string;
  applyUrl?: string;
  descriptionHtml?: string;
  descriptionPlain?: string;
  isListed?: boolean;
  compensation?: { compensationTierSummary?: string | null };
};

export function parseAshby(data: { jobs?: AshbyJob[] }, company: string): RawJob[] {
  return (data.jobs ?? [])
    .filter((job) => job.isListed !== false)
    .map((job) => {
      const locations = [job.location, ...(job.secondaryLocations ?? []).map((l) => l.location)].filter(Boolean);
      const type = (job.workplaceType ?? "").toLowerCase();
      const workMode: WorkMode = job.isRemote || type === "remote" ? "remote" : type === "hybrid" ? "hybrid" : type === "onsite" ? "onsite" : "unknown";
      let location = locations.join("; ");
      if (workMode === "remote" && !/remote/i.test(location)) location = location ? `${location}; Remote` : "Remote";
      return finish(
        {
          source: "ashby",
          sourceUrl: job.jobUrl,
          applyUrl: job.applyUrl ?? job.jobUrl,
          title: job.title.trim(),
          company,
          location,
          workMode,
          postedDate: toDay(job.publishedAt),
          description: job.descriptionPlain ?? htmlToText(job.descriptionHtml),
          salary: job.compensation?.compensationTierSummary ?? undefined,
        },
        job.descriptionHtml ?? "",
      );
    });
}

/** Fetch one company's board and keep relevant, fresh jobs in your locations. */
export async function fetchAtsBoard(kind: AtsKind, entry: Pick<WatchlistEntry, "name" | "slug">, ctx: CrawlContext): Promise<RawJob[]> {
  if (!entry.slug) return [];
  const url = ATS_ENDPOINTS[kind](entry.slug);
  const data = await ctx.http.json<unknown>(url);
  const jobs =
    kind === "greenhouse"
      ? parseGreenhouse(data as { jobs?: GreenhouseJob[] }, entry.name)
      : kind === "lever"
        ? parseLever(data as LeverJob[], entry.name)
        : parseAshby(data as { jobs?: AshbyJob[] }, entry.name);
  return jobs.filter(
    (job) =>
      isFresh(job, ctx.since, ctx.today) &&
      fitsProfileLocation(job.location, job.workMode, ctx.profile) &&
      isRelevant(job, ctx.profile),
  );
}

function atsAdapter(kind: AtsKind, label: string): SourceAdapter {
  return {
    id: kind,
    label,
    async fetchJobs(ctx) {
      const entries = ctx.profile.watchlist.filter((entry) => entry.ats === kind && entry.slug);
      const jobs: RawJob[] = [];
      const failures: string[] = [];
      for (const entry of entries) {
        try {
          jobs.push(...(await fetchAtsBoard(kind, entry, ctx)));
        } catch (error) {
          const message = `${entry.name}: ${describeError(error)}`;
          failures.push(message);
          ctx.warn(message);
        }
      }
      // Every board failing is a source failure; one bad slug is not.
      if (entries.length > 0 && failures.length === entries.length) {
        throw new Error(failures.join("; "));
      }
      return jobs;
    },
  };
}

export const greenhouse = atsAdapter("greenhouse", "Greenhouse boards");
export const lever = atsAdapter("lever", "Lever boards");
export const ashby = atsAdapter("ashby", "Ashby boards");
