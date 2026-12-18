import { contact, site } from "@/data/portfolio";
import type { Job, Resume } from "@job-tracker/lib/types";
import { isInAustralia } from "@job-tracker/lib/australia";

/**
 * Helpers for reaching a company without LinkedIn Premium.
 *
 * Everything here builds links you open yourself; nothing is fetched or scraped
 * (Google and LinkedIn both forbid automated scraping). Searches look for
 * contact details people have *published*: careers addresses, hiring posts that
 * say where to send a CV, public profiles. Addresses are never guessed.
 */

export type ContactLink = { label: string; hint: string; url: string };
export type ContactGroup = { title: string; why: string; links: ContactLink[] };

const google = (query: string) => `https://www.google.com/search?q=${encodeURIComponent(query)}`;

/** "https://www.backwaters.example.com/x" -> "backwaters.example.com". */
export function domainOf(url: string | null | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

/** The company name without legal suffixes or bracketed extras, casing untouched ("UST" stays "UST"). */
function tradeName(legalName: string): string {
  const stripped = legalName
    .replace(/\(.*?\)/g, " ")
    .replace(/\b(private|pvt\.?|limited|ltd\.?|llp|llc|inc\.?|incorporated|corp\.?|gmbh|plc)\b\.?/gi, " ")
    .replace(/[,.]+\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return stripped || legalName.trim();
}

/**
 * The name people actually use: "ATEAM INFOSOFT SOLUTIONS PRIVATE LIMITED" ->
 * "Ateam Infosoft Solutions". Exact-phrase searches on the legal name miss
 * most profiles and posts.
 */
export function searchName(legalName: string): string {
  const name = tradeName(legalName);
  // ALL CAPS reads like a shout and matches nothing better: title-case it.
  return name === name.toUpperCase() ? name.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : name;
}

export function contactSearches(companyName: string, domain: string): ContactGroup[] {
  const company = `"${searchName(companyName)}"`;

  const published: ContactLink[] = [];
  if (domain) {
    published.push(
      {
        label: `Hiring addresses at @${domain}`,
        hint: "careers@, hr@, jobs@ wherever they appear on the web",
        url: google(`"@${domain}" (careers OR jobs OR hr OR hiring OR talent OR recruitment)`),
      },
      {
        label: "Contact pages on their site",
        hint: "emails on the company's own pages",
        url: google(`site:${domain} (contact OR careers OR "join us") (email OR "@${domain}")`),
      },
      {
        label: "Their email format",
        hint: "first.last@ or first@? Directories often show it",
        url: google(`"${domain}" "email format"`),
      },
      {
        label: "Hunter.io domain search",
        hint: "public addresses with sources and the pattern (free account)",
        url: `https://hunter.io/search/${encodeURIComponent(domain)}`,
      },
    );
  }

  const posts: ContactLink[] = [
    {
      label: "Hiring posts with an email to send CVs",
      hint: "recruiters often post a work or Gmail address for applications",
      url: google(
        `site:linkedin.com/posts ${company} (hiring OR "we are hiring" OR opening) (resume OR cv) (${[
          '"@gmail.com"',
          ...(domain ? [`"@${domain}"`] : []),
          '"send"',
          '"share"',
        ].join(" OR ")})`,
      ),
    },
  ];

  const people: ContactLink[] = [
    {
      label: "Recruiters and talent acquisition",
      hint: "LinkedIn profiles via Google: no Premium needed to read them",
      url: google(`site:linkedin.com/in ${company} ("talent acquisition" OR recruiter OR "HR" OR "human resources")`),
    },
    {
      label: "Engineering managers and leads",
      hint: "the person who actually decides; ask for a referral or a call",
      url: google(`site:linkedin.com/in ${company} ("engineering manager" OR "tech lead" OR "head of engineering" OR CTO OR "VP engineering")`),
    },
  ];

  return [
    { title: "Addresses they published", why: "Start here: a published address is real and expects mail.", links: published },
    { title: "Hiring posts that say where to apply", why: "The author asked for CVs, often with an email in the post.", links: posts },
    { title: "Find a person by name", why: "Recruiters screen applications; engineering managers decide.", links: people },
  ]
    .filter((group) => group.links.length > 0)
    .map((group, index) => ({ ...group, title: `${index + 1}. ${group.title}` }));
}

/**
 * A short cold email, written for HR rather than engineers: plain words, one
 * ask. `salary` is only for posts that ask for it. The resume goes as an attachment (mailto can't add it), so no links to it.
 */
/**
 * `salary` is the LPA line from salaryLine(); it is left out for jobs in
 * Australia, where the email states your work rights instead.
 */
export function outreachEmail(
  job: Pick<Job, "title" | "source_url"> & { location?: string | null },
  companyName: string,
  resume: Resume = "backend",
  salary = "",
) {
  const company = tradeName(companyName);
  const australia = isInAustralia(job.location);
  const subject = `Application for ${job.title}: ${site.name}, 3+ years of experience`;
  const body = [
    "Hi,",
    "",
    `I came across the ${job.title} opening at ${company}${job.source_url ? ` (${job.source_url})` : ""} and would like to apply.`,
    "",
    resume === "full_stack"
      ? "I'm a full stack developer with 3+ years of experience across three product companies, working mainly with Node.js, NestJS, React and Angular. My resume is attached with the details."
      : "I'm a backend developer with 3+ years of experience across three product companies, working mainly with Node.js and NestJS. I've also worked on React and Angular projects. My resume is attached with the details.",
    "",
    ...(australia
      ? ["I have full working rights in Australia until 2028 and don't need sponsorship. I'm available to start immediately."]
      : ["I'm available to join immediately.", ...(salary ? [salary] : [])]),
    "",
    "If my profile looks like a fit, I'd be glad to set up a call. If someone else handles this role, I'd appreciate it if you could forward this to them.",
    "",
    "Thanks,",
    site.name,
    contact.phone,
  ].join("\n");
  return { subject, body };
}

export function mailtoHref(to: string, subject: string, body: string): string {
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
