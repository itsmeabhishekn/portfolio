import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { openNewestFirst } from "../src/core/newest-first.ts";
import { otherStack } from "../src/core/score.ts";
import { DEFAULT_PROFILE } from "../src/default-profile.ts";
import { locationInfo } from "../src/parse/location.ts";
import { fitsProfileLocation } from "../src/core/relevance.ts";
import { searchYears } from "../src/sources/instahyre.ts";
import type { CrawlContext, RawJob } from "../src/types.ts";

const context = (over: Partial<CrawlContext> = {}) => {
  const warnings: string[] = [];
  const ctx = {
    profile: DEFAULT_PROFILE,
    since: "2026-12-07",
    today: "2026-12-13",
    stopAt: Date.now() + 60_000,
    log: () => {},
    warn: (message: string) => warnings.push(message),
    ...over,
  } as CrawlContext;
  return { ctx, warnings };
};
const post = (postedDate?: string): RawJob => ({ source: "t", sourceUrl: "u", title: "Node.js Developer", company: "Acme", postedDate });

describe("openNewestFirst", () => {
  it("stops once posts are too old", async () => {
    const dates = ["2026-12-12", "2026-12-07", ...Array<string>(50).fill("2026-11-01")];
    let opened = 0;
    const jobs = await openNewestFirst(dates, async (d) => ((opened += 1), post(d)), context().ctx, "t");
    assert.equal(jobs.length, 2);
    assert.equal(opened, 10);
  });

  it("is not fooled by one old post or a broken page", async () => {
    const dates = ["2026-11-01", "broken", "2026-12-12", "2026-11-01", "2026-12-10"];
    const read = async (d: string) => {
      if (d === "broken") throw new Error("HTTP 500");
      return post(d);
    };
    assert.equal((await openNewestFirst(dates, read, context().ctx, "t")).length, 2);
  });

  it("returns what it has when time runs out", async () => {
    const { ctx, warnings } = context();
    const read = async (d: string) => {
      ctx.stopAt = 0;
      return post(d);
    };
    assert.equal((await openNewestFirst(["2026-12-12", "2026-12-11"], read, ctx, "t")).length, 1);
    assert.match(warnings[0], /ran out of time after 1 pages/);
  });
});

describe("choosing what to open", () => {
  it("skips titles for another stack", () => {
    assert.equal(otherStack("Java Full Stack Developer Pune", DEFAULT_PROFILE), "Java");
    assert.equal(otherStack("Java Node js Developer Pune", DEFAULT_PROFILE), null);
    assert.equal(otherStack("Backend Engineer", DEFAULT_PROFILE), null);
  });

  it("keeps Gurugram apart from the rest of Delhi NCR", () => {
    const fits = (place: string) => fitsProfileLocation(place, "onsite", DEFAULT_PROFILE);
    for (const place of ["Gurgaon", "Gurugram, Haryana", "Delhi NCR", "Pune", "Hyderabad, Telangana"]) assert.ok(fits(place), place);
    for (const place of ["Noida", "New Delhi", "Mumbai"]) assert.ok(!fits(place), place);
    assert.deepEqual(locationInfo("Gurgaon").places, ["gurugram"]);
  });

  it("searches the middle of the experience range", () => {
    assert.deepEqual(searchYears({ exp_min: 3, exp_max: 6 }), [4, 5]);
    assert.deepEqual(searchYears({ exp_min: 2, exp_max: 4 }), [3]);
  });
});
