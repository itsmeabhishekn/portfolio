import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Embed } from "../src/semantic/embedder.ts";
import { buildEvidence, loadEvidence, type Evidence } from "../src/semantic/evidence.ts";
import { matchJobs, splitPassages } from "../src/semantic/match.ts";

// Stands in for the model: one axis per topic, so similarity is predictable.
const TOPICS = ["kafka", "redis", "angular"];
const fakeEmbed: Embed = async (texts) =>
  texts.map((text) => {
    const vector = [...TOPICS.map((topic) => (text.toLowerCase().includes(topic) ? 1 : 0)), 0.1];
    const length = Math.hypot(...vector);
    return vector.map((value) => value / length);
  });

const evidence: Evidence[] = [
  { id: "a", source: "Acme", text: "Designed Kafka event flows" },
  { id: "b", source: "Acme", text: "Added Redis caching" },
];
const filler = "We are a friendly company with a nice office and free lunch every day of the week.";
const post = (line: string) => `${filler}\n${line.padEnd(140, ".")}\n${filler}`;

describe("splitPassages", () => {
  it("keeps passages short and loses no words", () => {
    const text = `${"word ".repeat(100)}\n• Kafka and event-driven services in production`;
    const passages = splitPassages(text);
    assert.ok(passages.every((passage) => passage.length <= 150));
    assert.equal(passages.join(" ").match(/word/g)?.length, 100);
  });

  it("gives each bullet its own passage, without the marker", () => {
    assert.deepEqual(splitPassages("What we look for:\n• Kafka consumers with retries\n• Redis caching for hot paths\n•\nPostgreSQL schema design work"), [
      "Kafka consumers with retries",
      "Redis caching for hot paths",
      "PostgreSQL schema design work",
    ]);
  });

  it("drops fragments too short to mean anything", () => {
    assert.deepEqual(splitPassages("Skills"), []);
  });
});

describe("matchJobs", () => {
  it("pairs a requirement with the closest work", async () => {
    const [kafka, redis] = await matchJobs(
      [{ description: post("Build Kafka consumers") }, { description: post("Tune Redis") }],
      evidence,
      fakeEmbed,
    );
    assert.equal(kafka?.matches[0].evidence, "Designed Kafka event flows");
    assert.match(kafka?.matches[0].asks ?? "", /Kafka consumers/);
    assert.equal(redis?.matches[0].evidence, "Added Redis caching");
  });

  it("reports no match rather than a weak one", async () => {
    const [result] = await matchJobs([{ description: post("Angular pages") }], evidence, fakeEmbed);
    assert.deepEqual(result?.matches, []);
  });

  it("skips posts with little or no text but keeps the order", async () => {
    const results = await matchJobs(
      [{}, { description: "Kafka" }, { description: post("Kafka") }],
      evidence,
      fakeEmbed,
    );
    assert.deepEqual(results.map((result) => result !== null), [false, false, true]);
  });
});

describe("evidence", () => {
  it("is built from work highlights and case studies", () => {
    const built = buildEvidence(
      [{ company: "Acme", highlights: ["Did X"] }],
      [{ slug: "s", title: "S", summary: "Sum.", stack: ["Node.js"], decisions: [{ title: "T", body: "B" }] }],
    );
    assert.deepEqual(built.map((item) => item.text), ["Did X", "Sum. Built with Node.js.", "T. B"]);
  });

  it("loads the site's real data without contact details", async () => {
    const texts = (await loadEvidence()).map((item) => item.text).join("\n");
    assert.match(texts, /Kafka/);
    assert.doesNotMatch(texts, /[\w.]+@[\w.]+\.\w+|\+91/);
  });
});
