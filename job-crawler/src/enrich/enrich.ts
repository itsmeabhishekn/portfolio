import type { CompanyHints, Fetcher } from "../types.ts";
import {
  domainMatchesCompany,
  isCandidateWebsite,
  parseAboutText,
  parseDuckDuckGo,
  parseHomePage,
  pickContactEmail,
} from "./company-site.ts";
import { extractEmails, isHiringEmail } from "../parse/html.ts";
import { recruiterSearchLinks, type SearchLink } from "./recruiter-links.ts";
import type { SearchHit, WebSearch } from "./web-search.ts";

export type CompanyRecord = {
  id: string;
  name: string;
  website: string | null;
  careers_page: string | null;
  linkedin_company_url: string | null;
  size: string | null;
  industry: string | null;
  hq_location: string | null;
  public_contact_email: string | null;
  contact_email_source: string | null;
  recruiter_search_urls: SearchLink[] | null;
  enriched_at: string | null;
};

export type CompanyPatch = Partial<Omit<CompanyRecord, "id" | "name">>;

/** Fill empty company fields from what job posts told us. Never overwrites. */
export function patchFromHints(row: CompanyRecord, hints: CompanyHints): CompanyPatch {
  const patch: CompanyPatch = {};
  if (!row.website && hints.website && isCandidateWebsite(hints.website)) patch.website = new URL(hints.website).origin;
  if (!row.careers_page && hints.careersPage) patch.careers_page = hints.careersPage;
  if (!row.linkedin_company_url && hints.linkedin) patch.linkedin_company_url = hints.linkedin;
  if (!row.public_contact_email && hints.email) {
    // Published on the job post itself: any address there is fair to keep.
    patch.public_contact_email = hints.email;
    patch.contact_email_source = hints.emailSource ?? null;
  }
  if (!row.size && hints.size) patch.size = hints.size;
  if (!row.industry && hints.industry) patch.industry = hints.industry;
  if (!row.hq_location && hints.hq) patch.hq_location = hints.hq;
  return patch;
}

// Once the search engine shows a bot check we stop asking for the rest of
// the run (no workarounds). Websites then come from job posts only.
const searchBlocked = new WeakSet<Fetcher>();

export const SEARCH_BLOCKED_MESSAGE = "skipped website search: DuckDuckGo answered with a bot check";

export function isSearchBlocked(http: Fetcher): boolean {
  return searchBlocked.has(http);
}

async function findWebsite(name: string, http: Fetcher): Promise<string | undefined> {
  if (searchBlocked.has(http)) return undefined;
  const query = `${name} official website`;
  const res = await http.get(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`);
  const html = await res.text();
  if (res.status === 202 || (/anomaly|captcha/i.test(html) && !/result__a/.test(html))) {
    searchBlocked.add(http);
    return undefined;
  }
  const hit = parseDuckDuckGo(html).find((url) => isCandidateWebsite(url) && domainMatchesCompany(url, name));
  return hit ? new URL(hit).origin : undefined;
}

/** The company's site among the search results, and the addresses shown next to them. */
export function readSearchHits(hits: SearchHit[], name: string): { website?: string; emails: { email: string; source: string }[] } {
  const site = hits.find(({ url }) => isCandidateWebsite(url) && domainMatchesCompany(url, name));
  return {
    website: site ? new URL(site.url).origin : undefined,
    emails: hits.flatMap(({ url, text }) => extractEmails(text).map((email) => ({ email, source: url }))),
  };
}

/**
 * Website, careers page, LinkedIn page URL, published hiring email, size,
 * industry and HQ for one company. Runs once per company; the result is cached
 * in public.companies (enriched_at).
 */
export async function enrichCompany(
  row: CompanyRecord,
  hints: CompanyHints,
  http: Fetcher,
  log: (message: string) => void,
  /** Without it, websites come from DuckDuckGo, which often refuses. */
  search?: WebSearch,
): Promise<CompanyPatch> {
  const patch: CompanyPatch = patchFromHints(row, hints);
  const current = { ...row, ...patch };

  let website = current.website ?? undefined;
  const emails: { email: string; source: string }[] = [];
  /** False when the search itself broke: leave the company for the next run. */
  let searched = true;
  if (search && (!website || !current.public_contact_email)) {
    try {
      const found = readSearchHits(await search(`${row.name} careers HR email contact`), row.name);
      emails.push(...found.emails);
      if (!website && found.website) website = patch.website = found.website;
    } catch (error) {
      searched = false;
      log(`enrich: search failed for ${row.name}: ${(error as Error).message}`);
    }
  } else if (!website) {
    try {
      website = await findWebsite(row.name, http);
      if (website) patch.website = website;
      searched = !isSearchBlocked(http);
    } catch (error) {
      log(`enrich: search failed for ${row.name}: ${(error as Error).message}`);
    }
  }

  if (website) {
    try {
      const home = parseHomePage(await http.text(website), website);
      emails.push(...home.emails);
      if (!current.careers_page && home.careersPage) patch.careers_page = home.careersPage;
      if (!current.linkedin_company_url && home.linkedin) patch.linkedin_company_url = home.linkedin;

      let facts = { size: home.size, industry: home.industry, hq: home.hq };
      if (home.aboutPage && (!current.size || !current.hq_location)) {
        try {
          const aboutHtml = await http.text(home.aboutPage);
          const about = parseAboutText(aboutHtml);
          facts = { size: about.size ?? facts.size, industry: facts.industry ?? about.industry, hq: about.hq ?? facts.hq };
          emails.push(...extractEmails(aboutHtml).map((email) => ({ email, source: home.aboutPage! })));
        } catch (error) {
          log(`enrich: about page failed for ${row.name}: ${(error as Error).message}`);
        }
      }
      if (!current.size && facts.size) patch.size = facts.size;
      if (!current.industry && facts.industry) patch.industry = facts.industry;
      if (!current.hq_location && facts.hq) patch.hq_location = facts.hq;

      const careersPage = patch.careers_page ?? current.careers_page;
      for (const page of [careersPage, home.contactPage]) {
        const best = pickContactEmail(emails, website);
        if (current.public_contact_email || (best && isHiringEmail(best.email)) || !page?.startsWith(website)) continue;
        try {
          emails.push(...extractEmails(await http.text(page)).map((email) => ({ email, source: page })));
        } catch {
          // A missing page is not worth a log line.
        }
      }
    } catch (error) {
      log(`enrich: ${website} failed for ${row.name}: ${(error as Error).message}`);
    }
    // Outside the try: search results can hold an address even if the site refuses us.
    if (!current.public_contact_email) {
      const picked = pickContactEmail(emails, website);
      if (picked) {
        patch.public_contact_email = picked.email;
        patch.contact_email_source = picked.source;
      }
    }
  }

  if (!row.recruiter_search_urls || row.recruiter_search_urls.length === 0) {
    patch.recruiter_search_urls = recruiterSearchLinks(row.name);
  }
  if (searched) patch.enriched_at = new Date().toISOString();
  return patch;
}
