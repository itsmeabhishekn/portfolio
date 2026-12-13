import assert from "node:assert/strict";
import { test } from "node:test";
import { enrichCompany, type CompanyRecord } from "../src/enrich/enrich.ts";
import { createTavilySearch, SearchUnavailableError, type SearchHit } from "../src/enrich/web-search.ts";
import type { Fetcher } from "../src/types.ts";

const company = (name: string): CompanyRecord => ({
  id: "c", name, website: null, careers_page: null, linkedin_company_url: null, size: null, industry: null,
  hq_location: null, public_contact_email: null, contact_email_source: null, recruiter_search_urls: null, enriched_at: null,
});

const site = (pages: Record<string, string>): Fetcher => {
  const text = async (url: string) => {
    const page = pages[url.replace(/\/$/, "")];
    if (page === undefined) throw new Error(`no page ${url}`);
    return page;
  };
  return { text, get: async (url) => new Response(await text(url)), json: async () => ({}) as never };
};

const enrich = (name: string, hits: SearchHit[], pages: Record<string, string>) =>
  enrichCompany(company(name), {}, site(pages), () => {}, async () => hits);

test("takes a hiring address that a search result shows on the company's domain", async () => {
  const patch = await enrich(
    "Acme Software Pvt Ltd",
    [
      { url: "https://jobs.example.org/acme", text: "Apply: hr@acmesoftware.in or agent@gmail.com" },
      { url: "https://www.acmesoftware.in/about", text: "Acme Software" },
    ],
    {},
  );
  assert.equal(patch.website, "https://www.acmesoftware.in");
  assert.equal(patch.public_contact_email, "hr@acmesoftware.in");
  assert.equal(patch.contact_email_source, "https://jobs.example.org/acme");
});

test("prefers a hiring address on the contact page over the front desk", async () => {
  const patch = await enrich("Acme Software", [{ url: "https://acmesoftware.in", text: "info@acmesoftware.in" }], {
    "https://acmesoftware.in": '<a href="/contact-us">Contact</a> info@acmesoftware.in',
    "https://acmesoftware.in/contact-us": "sales@acmesoftware.in careers@acmesoftware.in",
  });
  assert.equal(patch.public_contact_email, "careers@acmesoftware.in");
});

test("falls back to the front desk, never to sales or another company", async () => {
  const pages = { "https://acmesoftware.in": "sales@acmesoftware.in hr@other.in info@acmesoftware.in" };
  const hits = [{ url: "https://acmesoftware.in", text: "" }];
  assert.equal((await enrich("Acme Software", hits, pages)).public_contact_email, "info@acmesoftware.in");
  const none = await enrich("Acme Software", hits, { "https://acmesoftware.in": "sales@acmesoftware.in hr@other.in" });
  assert.equal(none.public_contact_email, undefined);
});

test("a failed search leaves the company for the next run", async () => {
  const patch = await enrichCompany(company("Acme Software"), {}, site({}), () => {}, async () => {
    throw new SearchUnavailableError("web search failed (432)");
  });
  assert.equal(patch.enriched_at, undefined);
});

test("stops calling the search service once it says no", async () => {
  let calls = 0;
  const search = createTavilySearch("key", (async () => {
    calls += 1;
    return new Response("{}", { status: 432 });
  }) as typeof fetch);
  await assert.rejects(search("a"), SearchUnavailableError);
  await assert.rejects(search("b"), SearchUnavailableError);
  assert.equal(calls, 1);
});
