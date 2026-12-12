import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_PROFILE } from "../src/default-profile.ts";
import { parseHimalayas } from "../src/sources/himalayas.ts";
import { jobSitemaps, shineSlugFits } from "../src/sources/shine.ts";

describe("himalayas", () => {
  const item = {
    title: "Senior Node.js Developer",
    companyName: "Acme",
    description: "<p>4-6 years with Node.js. Write to <a href='mailto:jobs@acme.io'>us</a>.</p>",
    locationRestrictions: ["India"],
    pubDate: 1797073112,
    expiryDate: 1802257111,
    guid: "https://himalayas.app/companies/acme/jobs/senior-node-js-developer",
  };

  it("reads dates, experience and the contact address", () => {
    const [job] = parseHimalayas({ jobs: [item] });
    assert.equal(job.postedDate, "2026-12-12");
    assert.equal(job.deadline, "2027-02-10");
    assert.equal(job.location, "Remote, India");
    assert.equal(job.expMin, 4);
    assert.match(job.description ?? "", /jobs@acme\.io/);
  });

  it("keeps worldwide jobs and drops ones closed to India", () => {
    const jobs = parseHimalayas({
      jobs: [
        { ...item, locationRestrictions: [] },
        { ...item, locationRestrictions: ["Brazil"] },
      ],
    });
    assert.deepEqual(jobs.map((job) => job.location), ["Remote, Worldwide"]);
  });
});

describe("shine", () => {
  const fits = (slug: string) => shineSlugFits(`https://www.shine.com/jobs/${slug}/acme/20195860`, DEFAULT_PROFILE);

  it("picks the job sitemaps from the index", () => {
    const xml = `<loc>https://www.shine.com/sitemaps/all_jd_2_sitemap.xml</loc><loc>https://www.shine.com/sitemaps/blog_sitemap.xml</loc>`;
    assert.deepEqual(jobSitemaps(xml), ["https://www.shine.com/sitemaps/all_jd_2_sitemap.xml"]);
  });

  it("opens posts in your cities, and stack matches that name no city", () => {
    assert.ok(fits("backend-engineer-bengaluru"));
    assert.ok(fits("node-js-developer"));
    assert.ok(!fits("node-js-developer-hyderabad"));
    assert.ok(!fits("java-full-stack-developer"));
    assert.ok(!fits("accountant-bengaluru"));
  });
});
