import { normaliseUrl, sameVersion, titleSimilarity } from "./text.ts";
import type { Article, Ranked, Tag } from "./types.ts";

/**
 * What a backend developer (Node.js, NestJS, Kafka, Redis, cloud) wants to
 * know about. A topic counts once per story: three times its weight when the
 * title matches, its weight when only the excerpt does.
 */
export const TOPICS: { name: string; tag: Tag; weight: number; pattern: RegExp }[] = [
  {
    name: "backend",
    tag: "Engineering",
    weight: 3,
    pattern: /\b(node\.?js|node \d+|nestjs|nest\.js|express\.?js|typescript|javascript|deno|bun|apis?|rest apis?|graphql|grpc|backend|back-end|microservices?|webhooks?|npm)\b/i,
  },
  {
    name: "data",
    tag: "Engineering",
    weight: 3,
    pattern: /\b(kafka|redis|valkey|postgres(ql)?|mongodb|mysql|sqlite|databases?|sql|queues?|message brokers?|rabbitmq|elasticsearch|clickhouse|cach(e|es|ing)|stream processing|event streaming)\b/i,
  },
  {
    name: "architecture",
    tag: "Engineering",
    weight: 3,
    pattern: /\b(system design|architecture|scalab\w*|distributed systems?|event[- ]driven|latency|throughput|performance|load balanc\w*|sharding|replication|consistency|rate limit\w*|idempoten\w*)\b/i,
  },
  {
    name: "infra",
    tag: "Engineering",
    weight: 2,
    pattern: /\b(docker|containers?|kubernetes|k8s|aws|lambda|serverless|cloud|devops|terraform|ci\/cd|github actions|observability|opentelemetry|outages?|incidents?|post-?mortems?|sre|linux|nginx)\b/i,
  },
  {
    name: "ai",
    tag: "AI",
    weight: 2,
    pattern: /\b(llms?|ai agents?|agentic|coding (assistants?|agents?)|copilot|claude|chatgpt|openai|anthropic|gemini|rag|mcp|model context protocol|inference|ai)\b/i,
  },
  {
    name: "security",
    tag: "Security",
    weight: 2,
    pattern: /\b(vulnerabilit(y|ies)|cve-\d+-\d+|security|breach(es)?|supply[- ]chain|malware|exploit(s|ed)?|zero[- ]day|leak(s|ed)?|ransomware)\b/i,
  },
  {
    name: "career",
    tag: "Career",
    weight: 2,
    pattern: /\b(layoffs?|laid off|hiring|job market|tech jobs|interviews?|interviewing|salar(y|ies)|recruit\w*|career)\b/i,
  },
  {
    name: "industry",
    tag: "Industry",
    weight: 1,
    pattern: /\b(acquires?|acquisition|funding|raises \$|ipo|open[- ]source|licen[cs]e|pricing|antitrust)\b/i,
  },
];

const RELEASE_BASE = 4;
/**
 * Per-source nudge. dev.to and AWS post many small tutorials and
 * announcements a day; the news sites should usually win a tie.
 */
export const SOURCE_WEIGHT: Record<string, number> = {
  "dev.to": -5,
  "AWS What's New": -3,
  InfoQ: 1,
  "The New Stack": 1,
  Lobsters: 1,
};
/** Tag order when a title matches several topics: the rarer, more urgent tag wins. */
const TAG_PRIORITY: Tag[] = ["Security", "Career", "AI", "Industry", "Engineering"];
/** Hacker News stories this popular get in on points alone, below topic matches. */
const HN_STANDALONE_POINTS = 400;

export function scoreArticle(article: Article): Ranked {
  const hits: { name: string; points: number }[] = [];
  for (const topic of TOPICS) {
    if (topic.pattern.test(article.title)) hits.push({ name: topic.name, points: topic.weight * 3 });
    else if (topic.pattern.test(article.excerpt)) hits.push({ name: topic.name, points: topic.weight });
  }
  hits.sort((a, b) => b.points - a.points);
  let score = hits.reduce((sum, hit) => sum + hit.points, 0);

  if (score > 0) score += SOURCE_WEIGHT[article.source] ?? 0;
  if (article.isRelease) score += RELEASE_BASE;
  if (article.points != null) {
    const popular = Math.log2(article.points / 40 + 1) * 2 + ((article.comments ?? 0) >= 100 ? 1 : 0);
    // A popular story on an unrelated topic still counts, but less.
    if (score > 0) score += popular;
    else if (article.points >= HN_STANDALONE_POINTS) score = popular / 2;
  }
  return {
    ...article,
    score: Math.max(0, Math.round(score * 10) / 10),
    topics: hits.map((h) => h.name),
    titleTopics: TOPICS.filter((t) => t.pattern.test(article.title)).map((t) => t.name),
  };
}

/** Same story from two places: keep one, with Hacker News numbers if either had them. */
function merge(keep: Ranked, drop: Ranked): Ranked {
  const hn = keep.points != null ? keep : drop.points != null ? drop : null;
  const better = drop.score > keep.score ? drop : keep;
  return {
    ...better,
    excerpt: better.excerpt || keep.excerpt || drop.excerpt,
    points: hn?.points,
    comments: hn?.comments,
    commentsUrl: hn?.commentsUrl,
    score: Math.max(keep.score, drop.score),
    topics: better.topics,
    titleTopics: better.titleTopics,
  };
}

export function dedupe(stories: Ranked[]): Ranked[] {
  const out: Ranked[] = [];
  const byUrl = new Map<string, number>();
  for (const story of stories) {
    const key = normaliseUrl(story.url);
    let at = byUrl.get(key);
    if (at == null) {
      at = out.findIndex((other) => titleSimilarity(other.title, story.title) >= 0.6 || sameVersion(other.title, story.title));
    }
    if (at >= 0) {
      out[at] = merge(out[at]!, story);
      byUrl.set(key, at);
    } else {
      byUrl.set(key, out.length);
      out.push(story);
    }
  }
  return out;
}

const ENGLISH = new Set(["the", "and", "to", "of", "is", "for", "in", "with", "on", "that", "this", "how", "you", "your"]);
const OTHER = new Set(["und", "der", "die", "das", "mit", "ein", "eine", "für", "direkt", "para", "como", "con", "los", "las", "une", "les", "des", "avec", "pour"]);

/** Most feeds are English; dev.to also carries posts in German, Spanish and more. */
export function looksEnglish(article: Article): boolean {
  const words = `${article.title} ${article.excerpt}`.toLowerCase().split(/[^a-zäöüßéèàçñ]+/);
  let en = 0;
  let other = 0;
  for (const w of words) {
    if (ENGLISH.has(w)) en += 1;
    else if (OTHER.has(w)) other += 1;
  }
  return other < 2 || en > other * 2;
}

export type PickOptions = { count?: number; perSource?: number; releases?: number };

/** Best stories first, with no source crowding out the rest. */
export function pick(articles: Article[], { count = 12, perSource = 3, releases = 2 }: PickOptions = {}): Ranked[] {
  const ranked = dedupe(articles.filter(looksEnglish).map(scoreArticle))
    .filter((story) => story.score > 0)
    .sort((a, b) => b.score - a.score || (b.points ?? 0) - (a.points ?? 0));
  const perSourceCount = new Map<string, number>();
  let releaseCount = 0;
  const chosen: Ranked[] = [];
  for (const story of ranked) {
    if (chosen.length >= count) break;
    const used = perSourceCount.get(story.source) ?? 0;
    if (used >= perSource) continue;
    if (story.isRelease && releaseCount >= releases) continue;
    perSourceCount.set(story.source, used + 1);
    if (story.isRelease) releaseCount += 1;
    chosen.push(story);
  }
  return chosen;
}

export function defaultTag(story: Ranked): Tag {
  if (story.isRelease) return "Release";
  const tags = new Set(TOPICS.filter((t) => story.titleTopics.includes(t.name)).map((t) => t.tag));
  const fromTitle = TAG_PRIORITY.find((tag) => tags.has(tag));
  if (fromTitle) return fromTitle;
  const first = TOPICS.find((topic) => topic.name === story.topics[0]);
  return first?.tag ?? "Industry";
}
