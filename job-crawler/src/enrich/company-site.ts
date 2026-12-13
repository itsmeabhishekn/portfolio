import * as cheerio from "cheerio";
import { normalizeCompany } from "../core/dedupe.ts";
import { absolute, extractEmails, findLinkedinCompany, htmlToText, isGeneralEmail, isHiringEmail, squash } from "../parse/html.ts";

/** Sites that are never a company's own website. */
const NOT_COMPANY_SITES =
  /(linkedin|naukri|glassdoor|indeed|ambitionbox|cutshort|instahyre|infopark|technopark|facebook|instagram|twitter|x\.com|youtube|wikipedia|crunchbase|zaubacorp|justdial|tofler|economictimes|apollo\.io|zoominfo|rocketreach|foundit|monster|shine\.com|wellfound|angel\.co|github|medium|quora|reddit|tracxn|owler|signalhire|lusha|google|bing|duckduckgo)\./i;

export function isCandidateWebsite(url: string): boolean {
  try {
    const { hostname, protocol } = new URL(url);
    return /^https?:$/.test(protocol) && !NOT_COMPANY_SITES.test(hostname);
  } catch {
    return false;
  }
}

/** Does the domain plausibly belong to this company? Guards against wrong search hits. */
export function domainMatchesCompany(url: string, company: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return false;
  }
  const label = host.split(".").slice(0, -1).join("");
  const tokens = normalizeCompany(company)
    .split(" ")
    .filter((t) => t.length >= 3);
  if (tokens.length === 0) return false;
  const joined = tokens.join("");
  return tokens.some((t) => label.includes(t)) || joined.includes(label) || label.includes(joined);
}

/** DuckDuckGo HTML results: the real URL is in the uddg parameter. */
export function parseDuckDuckGo(html: string): string[] {
  const $ = cheerio.load(html);
  const urls: string[] = [];
  $("a.result__a").each((_, el) => {
    const href = $(el).attr("href") ?? "";
    try {
      const parsed = new URL(href, "https://duckduckgo.com");
      const target = parsed.searchParams.get("uddg") ?? (parsed.hostname.endsWith("duckduckgo.com") ? null : parsed.toString());
      if (target) urls.push(target);
    } catch {
      // skip
    }
  });
  return urls;
}

export type SiteFacts = {
  careersPage?: string;
  aboutPage?: string;
  contactPage?: string;
  linkedin?: string;
  emails: { email: string; source: string }[];
  size?: string;
  industry?: string;
  hq?: string;
};

/** Links and facts from a company's own home page. */
export function parseHomePage(html: string, url: string): SiteFacts {
  const $ = cheerio.load(html);
  let careersPage: string | undefined;
  let aboutPage: string | undefined;
  let contactPage: string | undefined;
  const origin = new URL(url).origin;
  $("a[href]").each((_, el) => {
    const text = squash($(el).text()).toLowerCase();
    const href = $(el).attr("href") ?? "";
    const abs = absolute(href, url);
    if (!abs || (!abs.startsWith(origin) && !/careers|jobs/i.test(abs))) return;
    if (!careersPage && (/\b(careers?|jobs|join us|work with us|we'?re hiring|openings)\b/.test(text) || /\/(careers?|jobs)\b/i.test(href))) {
      careersPage = abs;
    }
    if (!aboutPage && abs.startsWith(origin) && (/\babout( us)?\b|\bcompany\b|\bwho we are\b/.test(text) || /\/about/i.test(href))) {
      aboutPage = abs;
    }
    if (!contactPage && abs.startsWith(origin) && (/\bcontact\b|\bget in touch\b|\breach us\b/.test(text) || /\/contact/i.test(href))) {
      contactPage = abs;
    }
  });
  const facts = parseAboutText(html);
  return {
    careersPage,
    aboutPage,
    contactPage,
    linkedin: findLinkedinCompany(html),
    emails: extractEmails(html).map((email) => ({ email, source: url })),
    ...facts,
  };
}

/** Size, industry, HQ from an about page (or the home page as a fallback). */
export function parseAboutText(html: string): Pick<SiteFacts, "size" | "industry" | "hq"> {
  const $ = cheerio.load(html);
  const meta = squash($('meta[name="description"]').attr("content") ?? $('meta[property="og:description"]').attr("content"));
  const text = htmlToText(html).replace(/\s+/g, " ");

  const size = text.match(/(\d{1,3}(?:,\d{3})*\+?)\s*\+?\s*(?:employees|people|professionals|team members|engineers|experts|strong team)/i)?.[0];
  const hq =
    text.match(/headquartered in ([A-Z][A-Za-z ,.-]{2,60}?)(?=[.;]|\s(?:with|and|since|we)\b)/i)?.[1] ??
    text.match(/\bbased (?:out of|in) ([A-Z][A-Za-z ,.-]{2,40}?)(?=[.;]|\s(?:with|and|since|we)\b)/)?.[1];

  return {
    size: size ? squash(size) : undefined,
    industry: meta ? meta.slice(0, 160) : undefined,
    hq: hq ? squash(hq).replace(/,$/, "") : undefined,
  };
}

/** The best published address on the company's own domain: a hiring one, else the front desk. */
export function pickContactEmail(emails: { email: string; source: string }[], website: string | undefined): { email: string; source: string } | undefined {
  if (!website) return undefined;
  let domain: string;
  try {
    domain = new URL(website).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return undefined;
  }
  const own = emails.filter(({ email }) => {
    const emailDomain = email.split("@")[1] ?? "";
    return emailDomain === domain || emailDomain.endsWith(`.${domain}`) || domain.endsWith(`.${emailDomain}`);
  });
  return own.find(({ email }) => isHiringEmail(email)) ?? own.find(({ email }) => isGeneralEmail(email));
}
