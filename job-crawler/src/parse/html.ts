import * as cheerio from "cheerio";

/** HTML (or text with entities) to readable plain text with line breaks kept. */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return "";
  const withBreaks = html
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|ul|ol)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ");
  const $ = cheerio.load(`<body>${withBreaks}</body>`);
  $("script, style, noscript").remove();
  return $("body")
    .text()
    .replace(/ /g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Decode entities once ("&lt;p&gt;" -> "<p>"), as some sites double-escape. */
export function decodeEntities(text: string): string {
  return cheerio.load(`<body>${text}</body>`)("body").text();
}

export function squash(text: string | null | undefined): string {
  return (text ?? "").replace(/\s+/g, " ").trim();
}

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const FAKE_EMAIL_DOMAINS = /(example\.(com|org|net)|sentry\.io|wixpress\.com|domain\.com|email\.com)$/i;
const FILE_LIKE = /\.(png|jpe?g|gif|webp|svg|css|js)$/i;

/** Email addresses written on the page: mailto links and visible text only. */
export function extractEmails(html: string): string[] {
  const found = new Set<string>();
  for (const match of html.matchAll(/mailto:([^"'?>\s]+)/gi)) {
    found.add(decodeURIComponent(match[1]).toLowerCase());
  }
  for (const match of htmlToText(html).matchAll(EMAIL_RE)) {
    found.add(match[0].toLowerCase());
  }
  return [...found].filter((email) => {
    const domain = email.split("@")[1] ?? "";
    return !FAKE_EMAIL_DOMAINS.test(domain) && !FILE_LIKE.test(email);
  });
}

/**
 * The description plus any address the post shows outside its text (an apply
 * box, a mailto link). The job drawer reads contacts from the description, so
 * an address that is not in it would be lost.
 */
export function withContacts(description: string, emails: string[]): string {
  const text = description.toLowerCase();
  const missing = emails.filter((email) => !text.includes(email));
  return missing.length > 0 ? `${description}\n\nContact: ${missing.join(", ")}`.trim() : description;
}

/** Addresses meant for hiring (careers@, hr@, jobs@ ...). */
export function isHiringEmail(email: string): boolean {
  return /^(careers?|hr|jobs?|recruit\w*|talent\w*|hiring|people|hrd|resume|cv)[._-]?\w*@/i.test(email);
}

/** The company's front desk (info@, contact@ ...). The board asks you before it uses one. */
export function isGeneralEmail(email: string): boolean {
  return /^(info|contact|contactus|hello|connect|enquir(y|ies)|inquir(y|ies)|office|mail|reach)@/i.test(email);
}

export type JobPostingLd = {
  title?: string;
  description?: string;
  datePosted?: string;
  validThrough?: string;
  employmentType?: string | string[];
  skills?: string | string[];
  jobLocationType?: string;
  url?: string;
  hiringOrganization?: { name?: string; sameAs?: string | string[]; url?: string };
  jobLocation?: unknown;
  applicantLocationRequirements?: unknown;
  experienceRequirements?: unknown;
  baseSalary?: {
    currency?: string;
    value?: { minValue?: number; maxValue?: number; value?: number; unitText?: string };
  };
};

/** Every schema.org JobPosting in the page's JSON-LD blocks. */
export function extractJobPostings(html: string): JobPostingLd[] {
  const $ = cheerio.load(html);
  const out: JobPostingLd[] = [];
  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(visit);
    const record = node as Record<string, unknown>;
    const type = record["@type"];
    if (type === "JobPosting" || (Array.isArray(type) && type.includes("JobPosting"))) {
      out.push(record as JobPostingLd);
    }
    if (record["@graph"]) visit(record["@graph"]);
  };
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      visit(JSON.parse($(el).text()));
    } catch {
      // Broken JSON-LD is common; ignore that block.
    }
  });
  return out;
}

/** "Kochi, Kerala" from the many shapes of schema.org jobLocation. */
export function jobLocationText(ld: JobPostingLd): string {
  const places = Array.isArray(ld.jobLocation) ? ld.jobLocation : [ld.jobLocation];
  const names = places
    .map((place) => {
      const address = (place as { address?: Record<string, unknown> } | undefined)?.address;
      if (!address) return "";
      return [address.addressLocality, address.addressRegion]
        .filter((part) => typeof part === "string" && part && part !== "-")
        .join(", ");
    })
    .filter(Boolean);
  const unique = [...new Set(names)];
  if (ld.jobLocationType === "TELECOMMUTE") unique.push("Remote");
  return unique.join("; ");
}

export function ldSalary(ld: JobPostingLd): string | undefined {
  const value = ld.baseSalary?.value;
  if (!value) return undefined;
  const currency = ld.baseSalary?.currency ?? "";
  const fmt = (n?: number) =>
    typeof n === "number" ? (currency === "INR" && n >= 100_000 ? `${(n / 100_000).toFixed(1).replace(/\.0$/, "")}L` : n.toLocaleString("en-IN")) : "";
  const min = fmt(value.minValue ?? value.value);
  const max = fmt(value.maxValue);
  if (!min && !max) return undefined;
  const unit = value.unitText ? `/${value.unitText.toLowerCase()}` : "";
  return `${currency} ${min}${max && max !== min ? `-${max}` : ""}${unit}`.trim();
}

/** Absolute URL or undefined. */
export function absolute(href: string | undefined, base: string): string | undefined {
  if (!href) return undefined;
  try {
    return new URL(href, base).toString();
  } catch {
    return undefined;
  }
}

export function findLinkedinCompany(html: string): string | undefined {
  const match = html.match(/https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/company\/[A-Za-z0-9_%.-]+/i);
  return match ? match[0].replace(/[/.]+$/, "") : undefined;
}
