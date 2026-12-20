import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { processJobs } from "../src/core/pipeline.ts";
import { DEFAULT_PROFILE } from "../src/default-profile.ts";
import { parseSeekEmail, toRawJob } from "../src/sources/seek-alerts.ts";

const html = readFileSync(new URL("./fixtures/seek-recommendations.html", import.meta.url), "utf8");
// A saved-search alert: each card is one link, with Seek's "Ask SEEK" salary box between cards.
const savedSearch = readFileSync(new URL("./fixtures/seek-saved-search.html", import.meta.url), "utf8");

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

test("seek-alerts: a saved-search alert lists every job, with nothing from around the cards", () => {
  const cards = parseSeekEmail(savedSearch);
  assert.equal(cards.length, 20);
  assert.deepEqual(cards.slice(0, 4).map((c) => [c.title, c.company, c.salary ?? null]), [
    ["Software Engineer", "Cox Purtell Staffing Services", "$140k - $165k p.a. + + Super"],
    ["Software Engineer - Java / SQL / AWS", "The Onset", "AUD 160000 - 190000 per annum"],
    // The "Ask SEEK" box after this card quotes what you should earn: not this job's pay.
    ["AI Engineer", "Pickles Auctions P/L", null],
    ["Senior Software Engineer", "NAVANTIA AUSTRALIA PTY LTD", null],
  ]);
  for (const card of cards) {
    assert.deepEqual(card.bullets, [], card.title);
    assert.match(card.link ?? "", /^https:\/\/www\.seek\.com\.au\/job\/9\d+$/);
  }
  assert.deepEqual(cards.at(-1)?.title, "Agentic AI Developer - CoPilot | Claude | Automation");
  assert.equal(cards[12].location, "Homebush West, Sydney NSW");
});

test("seek-alerts: a plain engineering title from an email is kept for scoring", () => {
  const raw = parseSeekEmail(savedSearch).map((card) => toRawJob(card, "2026-12-20"));
  const { counts } = processJobs(raw, { ...DEFAULT_PROFILE, locations: ["Sydney"] });
  // 20 cards; Kasada's Senior Software Engineer is listed twice.
  assert.equal(counts.irrelevant, 0);
  assert.equal(counts.kept, 19);
});
