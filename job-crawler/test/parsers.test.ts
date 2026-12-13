import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { DEFAULT_PROFILE } from "../src/default-profile.ts";
import {
  domainMatchesCompany,
  parseAboutText,
  parseDuckDuckGo,
  parseHomePage,
  pickContactEmail,
} from "../src/enrich/company-site.ts";
import { recruiterSearchLinks } from "../src/enrich/recruiter-links.ts";
import { toDay, isFresh, addDays } from "../src/parse/dates.ts";
import { parseExperience } from "../src/parse/experience.ts";
import { extractEmails, extractJobPostings, htmlToText, isHiringEmail } from "../src/parse/html.ts";
import { jobPostingToRaw } from "../src/parse/jobposting.ts";
import { detectWorkMode, locationInfo } from "../src/parse/location.ts";
import { extractSkills } from "../src/parse/skills.ts";
import { parseAshby, parseGreenhouse, parseLever } from "../src/sources/ats.ts";
import { detectAtsBoard, findJobLinks } from "../src/sources/careers-page.ts";
import { parseSitemap, slugLooksRelevant } from "../src/sources/cutshort.ts";
import { parseInfoparkDetail, parseInfoparkListing } from "../src/sources/infopark.ts";
import { instahyreItemToRaw, itemLocationFits } from "../src/sources/instahyre.ts";
import { parseTechnoparkDetail, parseTechnoparkList, technoparkDetailToJob } from "../src/sources/technopark.ts";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

describe("infopark", () => {
  it("parses listing cards", () => {
    const jobs = parseInfoparkListing(JSON.parse(fixture("infopark-listing.json")).all_jobs);
    assert.equal(jobs.length, 3);
    assert.deepEqual(
      { title: jobs[0].title, company: jobs[0].company, location: jobs[0].location, posted: jobs[0].postedDate, deadline: jobs[0].deadline },
      { title: "Node js developer", company: "iCodeBees Private Limited", location: "Infopark Kochi Phase 1", posted: "2026-07-23", deadline: "2026-07-31" },
    );
    assert.equal(jobs[0].sourceUrl, "https://infopark.in/company-jobs/details/450/24802");
    assert.equal(jobs[1].company, "Planet Media India ( PMIN Agency Pvt.Ltd.)");
  });

  it("decodes the double-escaped description and keeps only the job's email", () => {
    const detail = parseInfoparkDetail(fixture("infopark-detail.html"), "https://infopark.in/x");
    assert.match(detail.description ?? "", /^Digital Marketing Intern/);
    assert.doesNotMatch(detail.description ?? "", /<p>|&lt;/);
    assert.equal(detail.companyHints?.email, "info@bhooshansjr.in");
    assert.match(detail.description ?? "", /info@bhooshansjr\.in/);
    assert.doesNotMatch(detail.description ?? "", /info@infopark\.in/);
  });
});

describe("technopark", () => {
  it("parses the JSON list", () => {
    const jobs = parseTechnoparkList(JSON.parse(fixture("technopark-list.json")));
    assert.equal(jobs.length, 3);
    assert.equal(jobs[1].title, "Sr Node js Developer");
    assert.equal(jobs[1].sourceUrl, "https://technopark.in/job-details/34336");
    assert.equal(jobs[0].deadline, "2026-12-20");
  });

  it("reads the Inertia detail payload", () => {
    const base = parseTechnoparkList(JSON.parse(fixture("technopark-list.json")))[0];
    const detail = parseTechnoparkDetail(fixture("technopark-detail.html"));
    assert.ok(detail);
    const job = technoparkDetailToJob(detail, base);
    assert.equal(job.expMin, 15);
    assert.equal(job.workMode, "onsite");
    assert.equal(job.companyHints?.website, "https://www.ateamsoftsolutions.com");
    assert.equal(job.companyHints?.email, "recruiter@ateamsoftsolutions.com");
    assert.match(job.description ?? "", /recruiter@ateamsoftsolutions\.com/);
    assert.match(job.description ?? "", /Node\.js/);
  });
});

describe("cutshort", () => {
  it("parses the sitemap and keeps relevant slugs in your places", () => {
    const entries = parseSitemap(fixture("cutshort-sitemap.xml"));
    assert.equal(entries.length, 8);
    const relevant = entries.filter((e) => slugLooksRelevant(e.url, DEFAULT_PROFILE)).map((e) => e.url);
    assert.deepEqual(relevant, [
      "https://cutshort.io/job/Software-Engineer-Node-js-TypeScript-Kochi-Cochin-StarApps-blzzq8eP",
      "https://cutshort.io/job/Software-Engineer-React-Node-js-Remote-SleekSky-Technologies-U3ahFnXz",
    ]);
  });

  it("maps JSON-LD JobPosting to a job", () => {
    const ld = extractJobPostings(fixture("cutshort-detail.html"))[0];
    const job = jobPostingToRaw(ld, "cutshort", "https://cutshort.io/job/x");
    assert.ok(job);
    assert.equal(job.company, "Vikash Technologies");
    assert.equal(job.expMin, 4);
    assert.equal(job.expMax, 6);
    assert.equal(job.salary, "INR 25L-32L/year");
    assert.equal(job.postedDate, "2026-12-03");
    assert.ok(job.skills?.includes("NodeJS"));
  });
});

describe("instahyre", () => {
  it("maps search items and filters by location", () => {
    const items = JSON.parse(fixture("instahyre-search.json")).objects;
    const job = instahyreItemToRaw(items[0]);
    assert.equal(job.company, "Barq");
    assert.equal(job.companyHints?.size, "50 employees");
    const kerala = { ...DEFAULT_PROFILE, locations: ["Kochi", "Trivandrum"] };
    assert.equal(itemLocationFits(items[0], kerala), false);
    assert.equal(itemLocationFits(items[0], DEFAULT_PROFILE), true); // Bengaluru is on the list
    assert.equal(itemLocationFits({ ...items[0], locations: "Kochi,Work From Home" }, kerala), true);
  });
});

describe("ATS boards", () => {
  it("greenhouse: decodes escaped content", () => {
    const [job] = parseGreenhouse(JSON.parse(fixture("greenhouse.json")), "Razorpay");
    assert.equal(job.company, "Razorpay");
    assert.equal(job.location, "Bengaluru");
    assert.doesNotMatch(job.description ?? "", /&lt;|<div/);
    assert.equal(job.companyHints?.linkedin, "https://www.linkedin.com/company/razorpay");
  });

  it("lever: workplace type and epoch dates", () => {
    const [job] = parseLever(JSON.parse(fixture("lever.json")), "CRED");
    assert.equal(job.workMode, "onsite");
    assert.equal(job.postedDate, "2026-08-21");
    assert.ok(job.applyUrl?.endsWith("/apply"));
  });

  it("ashby: listed jobs with locations", () => {
    const jobs = parseAshby(JSON.parse(fixture("ashby.json")), "Plane");
    assert.equal(jobs[1].title, "Software Engineer, Backend (Node.js)");
    assert.equal(jobs[0].location, "Hyderabad, India");
    const remote = parseAshby({ jobs: [{ title: "Backend", jobUrl: "https://x", isRemote: true, location: "India" }] }, "X")[0];
    assert.equal(remote.workMode, "remote");
    assert.equal(remote.location, "India; Remote");
  });
});

describe("careers pages", () => {
  it("spots an embedded ATS board", () => {
    assert.deepEqual(detectAtsBoard('<script src="https://boards.greenhouse.io/embed/job_board?for=acme"></script>'), { kind: "greenhouse", slug: "acme" });
    assert.deepEqual(detectAtsBoard('<a href="https://jobs.lever.co/acme/123">Apply</a>'), { kind: "lever", slug: "acme" });
    assert.equal(detectAtsBoard("<p>No board</p>"), null);
  });

  it("finds job links whose text looks like your roles", () => {
    const html = `
      <a href="/jobs/1">Senior Node.js Developer</a>
      <a href="/jobs/2">Sales Executive</a>
      <a href="/about">About us</a>
      <a href="https://other.example/jobs/3">Backend Engineer (TypeScript)</a>`;
    const links = findJobLinks(html, "https://acme.example/careers", DEFAULT_PROFILE);
    assert.deepEqual(links.map((l) => l.url), ["https://acme.example/jobs/1", "https://other.example/jobs/3"]);
  });
});

describe("html helpers", () => {
  it("extracts published emails, not image names or placeholders", () => {
    const emails = extractEmails('<a href="mailto:Careers@Acme.in">Mail</a> hr@acme.in logo@2x.png you@example.com');
    assert.deepEqual(emails.sort(), ["careers@acme.in", "hr@acme.in"]);
  });

  it("knows hiring addresses", () => {
    assert.ok(isHiringEmail("careers@acme.in"));
    assert.ok(isHiringEmail("hr.team@acme.in"));
    assert.ok(isHiringEmail("jobs@acme.in"));
    assert.ok(!isHiringEmail("sales@acme.in"));
    assert.ok(!isHiringEmail("john@acme.in"));
  });

  it("turns HTML into readable text", () => {
    assert.equal(htmlToText("<p>One<br>Two</p><ul><li>A</li></ul>"), "One\nTwo\n• A");
  });
});

describe("dates", () => {
  it("parses the formats sources use", () => {
    assert.equal(toDay("07-Dec-2026"), "2026-12-07");
    assert.equal(toDay("2026-11-19"), "2026-11-19");
    assert.equal(toDay("2026-12-07T20:00:00Z"), "2026-12-08"); // 01:30 IST next day
    assert.equal(toDay(1787308401605), "2026-08-21");
    assert.equal(toDay("not a date"), undefined);
    assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  });

  it("keeps open or recent postings", () => {
    assert.ok(isFresh({ postedDate: "2026-12-01" }, "2026-11-20", "2026-12-08"));
    assert.ok(!isFresh({ postedDate: "2026-10-01" }, "2026-11-20", "2026-12-08"));
    assert.ok(!isFresh({ postedDate: "2026-12-01", deadline: "2026-12-05" }, "2026-11-20", "2026-12-08"));
    assert.ok(isFresh({}, "2026-11-20", "2026-12-08"));
  });
});

describe("experience", () => {
  const cases: [string, number | null, number | null][] = [
    ["3-6 yrs", 3, 6],
    ["NODE.JS DEVELOPER (Exp:3Yrs-6 Yrs)  Nos-13", 3, 6],
    ["NODE.JS DEVELOPER (Exp:6 month-1.5 Yrs)", 0.5, 1.5],
    ["Node.js Developer (4+yrs exp)", 4, null],
    ["Minimum 3 years of experience in Node", 3, null],
    ["5 years of experience with TypeScript", 5, null],
    ["3 to 5 years", 3, 5],
    ["Freshers", 0, 1],
    ["Duration: 3 Months", null, null],
  ];
  for (const [text, min, max] of cases) {
    it(text, () => {
      const exp = parseExperience(text);
      assert.deepEqual([exp.min, exp.max], [min, max]);
    });
  }
});

describe("location and skills", () => {
  it("classifies places and remote", () => {
    assert.deepEqual(locationInfo("Infopark Kochi Phase 1").places, ["kochi"]);
    assert.deepEqual(locationInfo("Technopark, Trivandrum").places, ["trivandrum"]);
    assert.equal(locationInfo("Remote, Canada; Remote, United States").remoteAbroadOnly, true);
    assert.equal(locationInfo("Remote - India").remoteAbroadOnly, false);
    assert.equal(locationInfo("Remote").remoteAbroadOnly, false);
  });

  it("detects work mode without reading 'distributed systems' as remote", () => {
    assert.equal(detectWorkMode("On-site (Work from Office)."), "onsite");
    assert.equal(detectWorkMode("Hybrid"), "hybrid");
    assert.equal(detectWorkMode("Remote"), "remote");
    const description =
      "You will build distributed systems with remote teams across three continents. " +
      "Day to day you will design APIs, review code, mentor juniors and keep our services fast and reliable for customers.";
    assert.equal(detectWorkMode("Senior Engineer", description), "unknown");
    assert.equal(detectWorkMode("Senior Engineer", `${description} This is a fully remote role.`), "remote");
  });

  it("extracts canonical skills", () => {
    const skills = extractSkills("Node JS, Nest.js, Postgres, React.js and AWS Lambda. Express your ideas. JavaScript");
    assert.deepEqual(skills, ["Node.js", "NestJS", "JavaScript", "PostgreSQL", "React", "AWS"]);
  });
});

describe("enrichment parsers", () => {
  it("reads DuckDuckGo result links", () => {
    const html = `<a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.acme.in%2F&rut=x">Acme</a>
      <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.linkedin.com%2Fcompany%2Facme">LinkedIn</a>`;
    assert.deepEqual(parseDuckDuckGo(html), ["https://www.acme.in/", "https://www.linkedin.com/company/acme"]);
  });

  it("matches a domain to the company name", () => {
    assert.ok(domainMatchesCompany("https://www.ateamsoftsolutions.com", "ATEAM INFOSOFT SOLUTIONS PRIVATE LIMITED"));
    assert.ok(domainMatchesCompany("https://bhooshansjr.in", "Bhooshan's Junior"));
    assert.ok(!domainMatchesCompany("https://www.naukri.com", "Acme Labs"));
  });

  it("finds careers, about, LinkedIn and facts on a home page", () => {
    const html = `<html><head><meta name="description" content="Acme builds logistics software for retailers."></head><body>
      <a href="/careers">Careers</a><a href="/about-us">About us</a>
      <a href="https://www.linkedin.com/company/acme-labs/">LinkedIn</a>
      <p>Headquartered in Kochi, Kerala. A 250+ employees strong team.</p>
      <a href="mailto:careers@acme.in">careers@acme.in</a> <a href="mailto:sales@acme.in">sales</a></body></html>`;
    const facts = parseHomePage(html, "https://www.acme.in");
    assert.equal(facts.careersPage, "https://www.acme.in/careers");
    assert.equal(facts.aboutPage, "https://www.acme.in/about-us");
    assert.equal(facts.linkedin, "https://www.linkedin.com/company/acme-labs");
    assert.equal(facts.size, "250+ employees");
    assert.equal(facts.hq, "Kochi, Kerala");
    assert.equal(facts.industry, "Acme builds logistics software for retailers.");
    assert.deepEqual(pickContactEmail(facts.emails, "https://www.acme.in"), { email: "careers@acme.in", source: "https://www.acme.in" });
  });

  it("never picks an address from another domain or an inbox for something else", () => {
    const emails = [
      { email: "careers@gmail.com", source: "x" },
      { email: "sales@acme.in", source: "x" },
    ];
    assert.equal(pickContactEmail(emails, "https://acme.in"), undefined);
    assert.equal(parseAboutText("<p>We are a team.</p>").size, undefined);
  });

  it("builds search links without fetching LinkedIn", () => {
    const links = recruiterSearchLinks("Acme Labs");
    assert.equal(links.length, 6);
    assert.ok(links.every((l) => l.url.startsWith("https://www.linkedin.com/search/") || l.url.startsWith("https://www.google.com/search")));
    assert.match(links[0].url, /keywords=Acme%20Labs%20recruiter/);
  });
});
