import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseSeekEmail, toRawJob } from "../src/sources/seek-alerts.ts";

const html = readFileSync(new URL("./fixtures/seek-recommendations.html", import.meta.url), "utf8");

test("seek-alerts: reads each job card in a Seek email", () => {
  const cards = parseSeekEmail(html);
  assert.deepEqual(
    cards.map((c) => [c.title, c.company, c.location, c.workMode ?? null]),
    [
      ["Software Engineer", "Mason Stevens", "Sydney NSW", null],
      ["Software Engineer", "The Onset", "Sydney NSW", "remote"],
      ["Staff Software Engineer (Full Stack / .Net)", "Commonwealth Bank", "Sydney NSW", "hybrid"],
      ["Software Developer", "Stepinsight", "Sydney NSW", "hybrid"],
      ["Junior Full Stack Developer Mandarin speaking", "KONEC Solutions Pty Ltd", "Macquarie Park, Sydney NSW", null],
      ["Production Support", "Private Advertiser", "Strathfield South, Sydney NSW", null],
      ["Get Paid to Appear in TV & Film – No Experience Needed (Sydney)", "OnCue Talent", "Sydney NSW", null],
    ],
  );
  const onset = cards[1];
  assert.equal(onset.salary, "$130K - $160K + Super");
  assert.equal(onset.bullets.length, 3);
  assert.equal(cards[3].salary, "$90,000 – $120,000 per year");
  assert.deepEqual(cards[4].bullets, ["Full time role, Monday - Friday", "Career growth opportunities"]);
});

test("seek-alerts: links go to the ad, even inside tracking links", () => {
  const cards = parseSeekEmail(html);
  assert.equal(cards[0].link, "https://www.seek.com.au/job/81234567");
  assert.equal(cards[1].link, "https://www.seek.com.au/job/81230001");
  // A tracking link that hides the ad is kept as it is: it still opens the ad.
  assert.equal(cards[2].link, "https://click.s.seek.com.au/opaque123");
});

test("seek-alerts: a card becomes an Australian job", () => {
  const job = toRawJob(parseSeekEmail(html)[1], "2026-12-18");
  assert.equal(job.source, "seek-alerts");
  assert.equal(job.location, "Sydney NSW, Australia");
  assert.equal(job.workMode, "remote");
  assert.equal(job.postedDate, "2026-12-18");
  assert.match(job.description ?? "", /TypeScript/);
  const noLink = toRawJob({ title: "Backend Engineer", company: "Acme", location: "Sydney NSW", bullets: [] }, "2026-12-18");
  assert.match(noLink.sourceUrl, /^https:\/\/www\.seek\.com\.au\/jobs\?keywords=Backend%20Engineer%20Acme$/);
});
