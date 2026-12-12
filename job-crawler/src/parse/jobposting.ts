import { toDay } from "./dates.ts";
import { experienceFromLd, parseExperience } from "./experience.ts";
import {
  extractEmails,
  withContacts,
  findLinkedinCompany,
  htmlToText,
  jobLocationText,
  ldSalary,
  type JobPostingLd,
} from "./html.ts";
import { detectWorkMode } from "./location.ts";
import type { RawJob } from "../types.ts";

const asArray = <T>(value: T | T[] | undefined): T[] => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

/** schema.org JobPosting -> RawJob. Used for Cutshort, Instahyre and careers pages. */
export function jobPostingToRaw(
  ld: JobPostingLd,
  source: string,
  url: string,
  fallbackCompany?: string,
): RawJob | null {
  const title = ld.title?.trim();
  const company = ld.hiringOrganization?.name?.trim() || fallbackCompany;
  if (!title || !company) return null;

  const descriptionHtml = ld.description ?? "";
  const description = htmlToText(descriptionHtml);
  const location = jobLocationText(ld);
  const fromLd = experienceFromLd(ld.experienceRequirements);
  const parsed = parseExperience(title, description);
  // Prefer a range written in the text ("3-6 years") over a bare minimum.
  const exp = parsed.max !== null || !fromLd ? parsed : fromLd;
  const skills = asArray(ld.skills)
    .flatMap((s) => String(s).split(","))
    .map((s) => s.replace(/\(.*?\)/g, "").trim())
    .filter(Boolean);
  const sameAs = asArray(ld.hiringOrganization?.sameAs);
  const emails = extractEmails(descriptionHtml);

  return {
    source,
    sourceUrl: url,
    applyUrl: ld.url || url,
    title,
    company,
    location: location || undefined,
    workMode: ld.jobLocationType === "TELECOMMUTE" ? "remote" : detectWorkMode(location, title, description.slice(0, 600)),
    experienceText: exp.text,
    expMin: exp.min,
    expMax: exp.max,
    salary: ldSalary(ld),
    postedDate: toDay(ld.datePosted),
    deadline: toDay(ld.validThrough),
    description: withContacts(description, emails),
    skills,
    companyHints: {
      website: ld.hiringOrganization?.url || undefined,
      linkedin: sameAs.find((s) => /linkedin\.com\/company/i.test(s)) ?? findLinkedinCompany(descriptionHtml),
      email: emails[0],
      emailSource: emails[0] ? url : undefined,
    },
  };
}
