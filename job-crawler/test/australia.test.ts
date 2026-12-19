import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_PROFILE } from "../src/default-profile.ts";
import { fitsProfileLocation } from "../src/core/relevance.ts";
import { scoreLocation } from "../src/core/score.ts";
import { locationInfo, locationKey } from "../src/parse/location.ts";
import { parseHimalayas } from "../src/sources/himalayas.ts";

const fits = (location: string, mode: "remote" | "onsite" | "hybrid" | "unknown" = "unknown") =>
  fitsProfileLocation(location, mode, DEFAULT_PROFILE);

describe("Sydney and Newcastle (NSW)", () => {
  it("knows the places", () => {
    assert.deepEqual(locationInfo("Sydney, New South Wales").places, ["sydney"]);
    assert.deepEqual(locationInfo("Macquarie Park NSW").places, ["sydney"]);
    assert.deepEqual(locationInfo("Newcastle, NSW, Australia").places, ["newcastle"]);
    assert.deepEqual(locationInfo("Maitland NSW").places, ["newcastle"]);
    assert.deepEqual(locationInfo("Gosford, NSW").places, ["central coast"]);
    assert.equal(locationKey("Sydney, NSW, Australia"), "sydney");
  });

  it("does not take Newcastle in England for Newcastle in NSW", () => {
    for (const place of ["Newcastle upon Tyne", "Newcastle, United Kingdom", "Newcastle-under-Lyme", "Newcastle, England"]) {
      assert.deepEqual(locationInfo(place).places, [], place);
    }
  });

  it("keeps Sydney, Newcastle and remote roles open to Australia", () => {
    for (const place of ["Sydney, Australia", "AU - Sydney", "Newcastle NSW", "Remote, Australia", "Remote - ANZ", "Australia; Melbourne; Remote"]) {
      assert.ok(fits(place), place);
    }
    assert.ok(fits("Australia", "remote"));
    assert.equal(scoreLocation({ location: "Remote, Australia", workMode: "remote" }, DEFAULT_PROFILE).points, 30);
  });

  it("skips the rest of Australia when not remote", () => {
    for (const place of ["Melbourne, Victoria", "Brisbane, Queensland", "Perth, WA"]) assert.ok(!fits(place, "onsite"), place);
  });

  it("does not take remote roles in Australia without an Australian place in the profile", () => {
    const india = { ...DEFAULT_PROFILE, locations: ["Kochi", "Bengaluru"] };
    assert.ok(!fitsProfileLocation("Remote, Australia", "remote", india));
  });
});

describe("remote next to an office", () => {
  it("reads 'City; Remote' as remote from that city's country", () => {
    for (const place of ["San Francisco; Remote", "SG - Singapore; Remote", "Manila; Remote", "California, USA, Remote", "Texas Remote; US Remote West Coast"]) {
      assert.equal(locationInfo(place, "remote").remoteAbroadOnly, true, place);
      assert.ok(!fits(place, "remote"), place);
    }
  });

  it("still keeps remote roles open to India or anywhere", () => {
    for (const place of ["Remote", "Remote - India", "Bengaluru; Remote", "Remote (APAC)", "Hybrid; Remote"]) {
      assert.ok(fits(place, "remote"), place);
    }
  });
});

describe("Himalayas", () => {
  const item = (locationRestrictions: string[]) => ({
    title: "Backend Engineer",
    companyName: "Acme",
    guid: `https://himalayas.app/jobs/${locationRestrictions.join("-") || "any"}`,
    locationRestrictions,
  });

  it("takes jobs open to Australia when asked", () => {
    const jobs = parseHimalayas({ jobs: [item(["Australia", "New Zealand"]), item(["United States"]), item([])] }, ["India", "Australia"]);
    assert.deepEqual(jobs.map((job) => job.location), ["Remote, Australia", "Remote, Worldwide"]);
  });

  it("takes only India by default", () => {
    assert.equal(parseHimalayas({ jobs: [item(["Australia"])] }).length, 0);
  });
});

describe("Adzuna", () => {
  it("reads results into jobs", async () => {
    const { parseAdzuna, searchTerms } = await import("../src/sources/adzuna.ts");
    const [job, predicted] = parseAdzuna({
      results: [
        {
          id: "1",
          title: "Senior <strong>Node.js</strong> Developer",
          description: "Build APIs with Node.js, TypeScript and PostgreSQL. 3+ years of experience\u2026",
          created: "2026-12-17T03:00:00Z",
          redirect_url: "https://www.adzuna.com.au/land/ad/1",
          company: { display_name: "Acme Pty Ltd" },
          location: { display_name: "Sydney, New South Wales", area: ["Australia", "New South Wales", "Sydney"] },
          salary_min: 130000,
          salary_max: 150000,
          salary_is_predicted: "0",
        },
        {
          id: "2",
          title: "Backend Engineer",
          redirect_url: "https://www.adzuna.com.au/land/ad/2",
          location: { display_name: "Newcastle, Newcastle Area" },
          salary_min: 90000,
          salary_is_predicted: "1",
        },
      ],
    });
    assert.equal(job.title, "Senior Node.js Developer");
    assert.equal(job.location, "Sydney, New South Wales, Australia");
    assert.equal(job.salary, "A$130-150k");
    assert.equal(job.postedDate, "2026-12-17");
    assert.equal(job.expMin, 3);
    assert.ok(fits(job.location!));
    assert.equal(predicted.salary, undefined, "Adzuna's guess is not the advert's salary");
    assert.ok(fits(predicted.location!), predicted.location);
    assert.deepEqual(searchTerms(["node", "full stack", "NestJS"]), { words: "node nestjs", phrases: ["full stack"] });
  });
});
