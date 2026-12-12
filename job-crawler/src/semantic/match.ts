import type { RawJob } from "../types.ts";
import type { Embed } from "./embedder.ts";
import type { Evidence } from "./evidence.ts";

/** A line of the job post and the piece of my work closest to it. */
export type EvidenceMatch = { asks: string; source: string; evidence: string; similarity: number };
export type SemanticMatch = {
  /** Mean cosine of the best few passages with their closest evidence. */
  similarity: number;
  matches: EvidenceMatch[];
};

const PASSAGE_CHARS = 150;
const MIN_PASSAGE_CHARS = 25;
/** Posts with less text than this say too little to compare. */
const MIN_DESCRIPTION_CHARS = 150;
const TOP_PASSAGES = 4;
const TOP_MATCHES = 3;
/** On real posts, pairs under this were mostly unrelated. */
const MIN_MATCH_SIMILARITY = 0.7;

/** Crawled posts mark list items with any of these. */
const BULLET = /^[•●▪·*–-]\s*/;
/** "Requirements:" on its own line. */
const HEADING = /^.{1,60}:$/;

const dot = (a: number[], b: number[]) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const round = (value: number) => Math.round(value * 1000) / 1000;

/**
 * Pack lines (or sentences, when a line is long) into passages of about one
 * requirement each; a bullet always starts a new one. Longer passages blur the
 * requirement into its neighbours.
 */
export function splitPassages(text: string): string[] {
  const pieces = text
    .split("\n")
    .flatMap((line) => (line.length > PASSAGE_CHARS ? line.split(/(?<=[.!?;])\s+/) : [line]))
    .flatMap((piece) => piece.match(new RegExp(`.{1,${PASSAGE_CHARS}}(?=\\s|$)|.{1,${PASSAGE_CHARS}}`, "g")) ?? [])
    .map((piece) => piece.trim())
    .filter((piece) => piece && !HEADING.test(piece));
  const passages: string[] = [];
  let current = "";
  for (const piece of pieces) {
    if (current && (BULLET.test(piece) || current.length + piece.length + 1 > PASSAGE_CHARS)) {
      passages.push(current);
      current = "";
    }
    current = current ? `${current}\n${piece}` : piece;
  }
  if (current) passages.push(current);
  return passages.map((passage) => passage.replace(BULLET, "").trim()).filter((passage) => passage.length >= MIN_PASSAGE_CHARS);
}

/**
 * One result per job, in order; null when the post has too little text.
 *
 * Broad evidence ("React frontend over Node.js microservices") is fairly close
 * to every post. So pairs are ranked by how far they beat that evidence's
 * average over all passages in this run, and each passage and each piece of
 * evidence is used once per job.
 */
export async function matchJobs(
  jobs: Pick<RawJob, "description">[],
  evidence: Evidence[],
  embed: Embed,
): Promise<(SemanticMatch | null)[]> {
  const perJob = jobs.map(({ description = "" }) =>
    description.length < MIN_DESCRIPTION_CHARS ? [] : splitPassages(description),
  );
  const passages = perJob.flat();
  if (passages.length === 0 || evidence.length === 0) return jobs.map(() => null);

  const evidenceVectors = await embed(evidence.map((item) => item.text));
  // similarities[passage][evidence]
  const similarities = (await embed(passages)).map((passage) => evidenceVectors.map((vector) => dot(passage, vector)));
  const usual = evidence.map((_, e) => mean(similarities.map((row) => row[e])));

  let offset = 0;
  return perJob.map((own) => {
    const rows = similarities.slice(offset, offset + own.length);
    offset += own.length;
    if (own.length === 0) return null;

    const best = rows.map((row) => Math.max(...row)).sort((a, b) => b - a);
    const pairs = rows
      .flatMap((row, p) => row.map((similarity, e) => ({ p, e, similarity, lift: similarity - usual[e] })))
      .sort((a, b) => b.lift - a.lift);
    const matches: EvidenceMatch[] = [];
    const usedPassages = new Set<number>();
    const usedEvidence = new Set<number>();
    for (const { p, e, similarity } of pairs) {
      if (matches.length === TOP_MATCHES) break;
      if (similarity < MIN_MATCH_SIMILARITY) continue;
      if (usedPassages.has(p) || usedEvidence.has(e)) continue;
      usedPassages.add(p);
      usedEvidence.add(e);
      matches.push({
        asks: own[p],
        source: evidence[e].source,
        evidence: evidence[e].text,
        similarity: round(similarity),
      });
    }
    return { similarity: round(mean(best.slice(0, TOP_PASSAGES))), matches };
  });
}
