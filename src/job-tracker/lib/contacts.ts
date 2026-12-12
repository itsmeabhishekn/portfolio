import { contact, site } from "@/data/portfolio";
import type { Job } from "@job-tracker/lib/types";

/**
 * Helpers for reaching a company without LinkedIn Premium.
 *
 * Everything here builds links you open yourself; nothing is fetched or scraped
 * (Google and LinkedIn both forbid automated scraping). Searches look for
 * contact details people have *published*: careers addresses, hiring posts that
 * say where to send a CV, public profiles. Personal addresses are never guessed:
 * only work-address patterns on the company's own domain.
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

/** A short, searchable role keyword from a messy title ("Sr. Node JS Developer (3-6 yrs)" -> "Node.js"). */
function roleKeyword(title: string): string {
  const t = title.toLowerCase();
  if (/\bnest\s*\.?js\b/.test(t)) return "NestJS";
  if (/\bnode\s*\.?\s*js\b|\bnode\b/.test(t)) return "Node.js";
  if (/full[\s-]*stack/.test(t)) return "full stack";
  if (/backend|back[\s-]end/.test(t)) return "backend";
  return "software engineer";
}

export function contactSearches(job: Pick<Job, "title" | "location">, companyName: string, domain: string): ContactGroup[] {
  const company = `"${searchName(companyName)}"`;
  const role = roleKeyword(job.title);
  const city = (job.location ?? "").split(",").pop()?.trim() ?? "";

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
    {
      label: `Posts about this ${role} opening`,
      hint: "the post author is usually the recruiter or hiring manager",
      url: google(`site:linkedin.com/posts ${company} "${role}" (hiring OR opening OR "looking for")`),
    },
    {
      label: "Hiring posts on X",
      hint: "engineers and founders often post openings here",
      url: google(`site:x.com ${company} (hiring OR "we're hiring")`),
    },
  ];
  if (city) {
    posts.push({
      label: `${role} openings posted with an email in ${city}`,
      hint: "not just this company: other leads near you",
      url: google(`site:linkedin.com/posts "${role}" hiring "${city}" ("@gmail.com" OR "send your resume" OR "share your cv")`),
    });
  }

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
    {
      label: `${role} engineers there`,
      hint: "peers can refer you, which beats a cold application",
      url: google(`site:linkedin.com/in ${company} ("${role}" OR backend OR "software engineer")`),
    },
    {
      label: "GitHub profiles",
      hint: "some engineers show a public email on their profile",
      url: `https://github.com/search?q=${encodeURIComponent(searchName(companyName))}&type=users`,
    },
    {
      label: "LinkedIn people search",
      hint: "free to search; use it to get names, then email them",
      url: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${searchName(companyName)} recruiter`)}`,
    },
  ];

  return [
    { title: "1. Addresses they published", why: "Start here: a published address is real and expects mail.", links: published },
    { title: "2. Hiring posts that say where to apply", why: "The author asked for CVs, often with an email in the post.", links: posts },
    { title: "3. Find a person by name", why: "Get a recruiter's or manager's name, then build their work address below.", links: people },
  ].filter((group) => group.links.length > 0);
}

export type EmailGuess = { email: string; pattern: string };

/** Splits "Dr. Priya  K. Menon" -> { first: "priya", last: "menon" }. */
export function parseName(name: string): { first: string; last: string } | null {
  const parts = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\b(dr|mr|mrs|ms|miss)\.?\s+/g, "")
    .split(/\s+/)
    .map((part) => part.replace(/[^a-z]/g, ""));
  const words = parts.filter(Boolean);
  if (words.length === 0) return null;
  const first = words[0];
  // Skip middle initials: "priya k menon" -> last = "menon".
  const last = words.length > 1 ? words[words.length - 1] : "";
  return { first, last };
}

/**
 * Likely work addresses, most common pattern first. These are guesses: a
 * published address at the same company tells you which one is right.
 */
export function emailGuesses(name: string, domain: string): EmailGuess[] {
  const parsed = parseName(name);
  const host = domain.trim().toLowerCase().replace(/^@/, "");
  if (!parsed || !host) return [];
  const { first, last } = parsed;
  const f = first[0];
  const l = last[0] ?? "";
  const candidates: [string, string][] = last
    ? [
        [`${first}.${last}`, "first.last"],
        [first, "first"],
        [`${f}${last}`, "flast"],
        [`${first}${last}`, "firstlast"],
        [`${f}.${last}`, "f.last"],
        [`${first}${l}`, "firstl"],
        [`${first}_${last}`, "first_last"],
        [last, "last"],
      ]
    : [[first, "first"]];
  const seen = new Set<string>();
  return candidates
    .map(([local, pattern]) => ({ email: `${local}@${host}`, pattern }))
    .filter(({ email }) => (seen.has(email) ? false : (seen.add(email), true)));
}

/**
 * A short cold email, written for HR rather than engineers: plain words, one
 * ask. The resume goes as an attachment (mailto can't add it), so no links to it.
 */
export function outreachEmail(job: Pick<Job, "title" | "source_url">, companyName: string, recipientName: string) {
  const first = parseName(recipientName)?.first;
  const greeting = first ? `Hi ${first[0].toUpperCase()}${first.slice(1)},` : "Hi,";
  const company = tradeName(companyName);
  const subject = `Application for ${job.title}: ${site.name}, 3+ years of experience`;
  const body = [
    greeting,
    "",
    `I came across the ${job.title} opening at ${company}${job.source_url ? ` (${job.source_url})` : ""} and would like to apply.`,
    "",
    "I'm a backend developer with 3+ years of experience across three product companies, working mainly with Node.js and NestJS. I've also worked on React and Angular projects. My resume is attached with the details.",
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
