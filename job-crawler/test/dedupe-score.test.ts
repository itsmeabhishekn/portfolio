import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dedupeJobs, dedupeKey, normalizeCompany, normalizeTitle } from "../src/core/dedupe.ts";
import { processJobs } from "../src/core/pipeline.ts";
import { fitsProfileLocation, isExcludedCompany, isRelevant } from "../src/core/relevance.ts";
import { scoreExperience, scoreJob, scoreLocation } from "../src/core/score.ts";
import { DEFAULT_PROFILE } from "../src/default-profile.ts";
import type { Profile, RawJob } from "../src/types.ts";

const profile: Profile = { ...DEFAULT_PROFILE, locations: ["Kochi", "Trivandrum"], excluded_companies: ["Bad Corp"] };

const job = (overrides: Partial<RawJob>): RawJob => ({
  source: "test",
  sourceUrl: "https://example.test/job",
  title: "Node.js Developer",
  company: "Acme Labs Pvt Ltd",
  location: "Kochi",
  ...overrides,
});

describe("dedupe", () => {
  it("normalises company names", () => {
    assert.equal(normalizeCompany("ATEAM INFOSOFT SOLUTIONS PRIVATE LIMITED"), "ateam");
    assert.equal(normalizeCompany("Penguin Data Centre Pvt.Ltd."), "penguin data centre");
    assert.equal(normalizeCompany("Planet Media India ( PMIN Agency Pvt.Ltd.)"), "planet media");
    assert.equal(normalizeCompany("Tech Solutions"), "tech solutions");
  });

  it("normalises titles", () => {
    assert.equal(normalizeTitle("Sr. Node JS Developer"), "senior nodejs developer");
    assert.equal(normalizeTitle("NODE.JS DEVELOPER (Exp:3Yrs-6 Yrs)  Nos-13"), "nodejs developer");
    assert.equal(normalizeTitle("Node.js Developer (4+yrs exp)"), "nodejs developer");
    assert.equal(normalizeTitle("Expert Node Engineer"), "expert nodejs engineer");
  });

  it("builds the same key for the same job seen on two sites", () => {
    const a = dedupeKey(job({ company: "StarApps Pvt Ltd", title: "Sr Node.js Developer", location: "Infopark Kochi Phase 1" }));
    const b = dedupeKey(job({ company: "StarApps", title: "Senior Node JS Developer", location: "Kochi (Cochin)" }));
    assert.equal(a, b);
    assert.equal(a, "starapps|senior nodejs developer|kochi");
  });

  it("keeps different locations apart", () => {
    assert.notEqual(dedupeKey(job({ location: "Kochi" })), dedupeKey(job({ location: "Trivandrum" })));
    assert.equal(dedupeKey(job({ location: "Remote, India", workMode: "remote" })).split("|")[2], "remote");
  });

  it("keeps the richer duplicate", () => {
    const short = job({ description: "short" });
    const long = job({ description: "a much longer description of the role" });
    const kept = dedupeJobs([short, long]);
    assert.equal(kept.length, 1);
    assert.equal(kept[0].description, long.description);
  });
});

describe("relevance", () => {
  it("keeps keyword titles and generic titles with your top skills", () => {
    assert.ok(isRelevant(job({ title: "Backend Engineer" }), profile));
    assert.ok(isRelevant(job({ title: "Software Engineer", skills: ["NestJS"] }), profile));
    assert.ok(!isRelevant(job({ title: "Software Engineer", description: "We use Java and Spring." }), profile));
    assert.ok(!isRelevant(job({ title: "Digital Marketing Executive" }), profile));
    assert.ok(!isRelevant(job({ title: "Node.js Sales Executive" }), profile));
  });

  it("excludes companies by normalised name", () => {
    assert.ok(isExcludedCompany("Bad Corp Pvt Ltd", profile));
    assert.ok(!isExcludedCompany("Badminton Club", profile));
  });

  it("checks locations strictly for big boards", () => {
    assert.ok(fitsProfileLocation("Kochi, Kerala", "onsite", profile));
    assert.ok(fitsProfileLocation("Remote - India", "remote", profile));
    assert.ok(!fitsProfileLocation("Remote, United States", "remote", profile));
    assert.ok(!fitsProfileLocation("Bengaluru", "onsite", profile));
    assert.ok(!fitsProfileLocation("Remote", "remote", { ...profile, remote_ok: false }));
  });
});

describe("score", () => {
  it("scores a perfect match 100 with reasons", () => {
    const result = scoreJob(
      job({ skills: ["Node.js", "NestJS", "Kafka", "Redis"], expMin: 3, expMax: 6, location: "Infopark, Kochi" }),
      profile,
    );
    assert.equal(result.score, 100);
    assert.deepEqual(result.reasons, [
      "Skills: Node.js, NestJS, Kafka, Redis (4 of 4) +35",
      'Title matches "node" +15',
      "Location: Kochi +30",
      "Experience 3-6 yrs fits +20",
    ]);
  });

  it("gives learning skills half weight", () => {
    const result = scoreJob(job({ title: "Frontend Developer", skills: ["React", "Next.js"], expMin: 3, expMax: 5 }), profile);
    assert.match(result.reasons[0], /React, Next\.js \(2 of 2\) \+18/);
  });

  it("does not punish long skill lists beyond six", () => {
    const skills = ["Node.js", "NestJS", "TypeScript", "Kafka", "Redis", "Docker", "Java", "Python", "Go", "PHP"];
    assert.match(scoreJob(job({ skills }), profile).reasons[0], /\+35$/);
  });

  it("penalises another specialism in the title", () => {
    const java = scoreJob(job({ title: "Full Stack Developer (Java & Angular)", skills: ["Java", "Angular", "JavaScript"] }), profile);
    assert.ok(java.reasons.some((r) => r.startsWith("Title points to Java")));
    const mixed = scoreJob(job({ title: "Technical Lead – Java / Node.js / TypeScript" }), profile);
    assert.ok(!mixed.reasons.some((r) => r.startsWith("Title points to")));
  });

  it("scores location fit", () => {
    assert.equal(scoreLocation({ location: "Technopark, Trivandrum" }, profile).points, 30);
    assert.equal(scoreLocation({ location: "Remote", workMode: "remote" }, profile).points, 30);
    assert.equal(scoreLocation({ location: "Remote (EMEA)", workMode: "remote" }, profile).points, 10);
    assert.equal(scoreLocation({ location: "Thrissur" }, profile).points, 15);
    assert.equal(scoreLocation({ location: undefined }, profile).points, 10);
    assert.equal(scoreLocation({ location: "Pune" }, profile).points, 0);
  });

  it("scores experience fit", () => {
    assert.equal(scoreExperience({ expMin: 3, expMax: 6 }, profile).points, 20);
    assert.equal(scoreExperience({ expMin: 5, expMax: 8 }, profile).points, 20);
    assert.equal(scoreExperience({ expMin: 7, expMax: null }, profile).points, 10);
    assert.equal(scoreExperience({ expMin: 10, expMax: null }, profile).points, 0);
    assert.equal(scoreExperience({ expMin: 0, expMax: 1 }, profile).points, 0);
    assert.equal(scoreExperience({ expMin: 1, expMax: 2 }, profile).points, 10);
    assert.equal(scoreExperience({ expMin: null, expMax: null }, profile).points, 10);
  });

  it("stays within 0-100", () => {
    const worst = scoreJob(job({ title: "QA Automation Engineer", location: "Pune", skills: ["Java"], expMin: 12 }), profile);
    assert.ok(worst.score >= 0 && worst.score <= 100);
  });
});

describe("pipeline", () => {
  it("drops excluded, irrelevant and wrong-city jobs, then dedupes", () => {
    const { jobs, counts } = processJobs(
      [
        job({ title: "Node.js Developer", location: "Kochi" }),
        job({ title: "Node JS Developer", location: "Kochi, Kerala", source: "other" }),
        job({ title: "Node.js Developer", company: "Bad Corp" }),
        job({ title: "Accountant" }),
        job({ title: "Node.js Developer", location: "Pune" }),
      ],
      profile,
    );
    assert.equal(jobs.length, 1);
    assert.deepEqual(counts, { found: 5, kept: 1, excluded: 1, irrelevant: 1, wrongPlace: 1 });
    assert.ok(jobs[0].score > 0 && jobs[0].reasons.length > 0);
  });
});
