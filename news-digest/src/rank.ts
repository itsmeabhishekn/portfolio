import { normaliseUrl, sameVersion, stemmedWords, titleSimilarity } from "./text.ts";
import { isPrerelease } from "./sources/prerelease.ts";
import type { Article, BigStory, Ranked, Tag } from "./types.ts";

/**
 * Words that put a story in a backend setting. Loose words like "API" or
 * "performance" only count next to one of these, so "ML Kit Decisions API
 * for Android" is not backend news.
 */
const BACKEND_CONTEXT =
  /\b(server(s|less)?|backend|back-end|databases?|node\.?js|nestjs|kafka|redis|postgres(ql)?|mongodb|microservices?|distributed|clusters?|queues?|kubernetes|docker|cloud|gateway|http|grpc|sql)\b/i;

/**
 * What a backend developer (Node.js, NestJS, Kafka, Redis, cloud) who follows
 * AI closely wants to know about. A topic counts once per story: three times
 * its weight when the title matches, its weight when only the excerpt does.
 */
export const TOPICS: { name: string; tag: Tag; weight: number; pattern: RegExp; needsContext?: boolean }[] = [
  {
    name: "backend",
    tag: "Engineering",
    weight: 3,
    pattern: /\b(node\.?js|node \d+|nestjs|nest\.js|express\.?js|typescript|deno|bun|graphql|grpc|backend|back-end|microservices?|webhooks?|npm)\b/i,
  },
  {
    name: "data",
    tag: "Engineering",
    weight: 3,
    pattern: /\b(kafka|redis|valkey|postgres(ql)?|mongodb|mysql|sqlite|databases?|message brokers?|rabbitmq|elasticsearch|clickhouse|stream processing|event streaming)\b/i,
  },
  {
    name: "architecture",
    tag: "Engineering",
    weight: 3,
    pattern: /\b(system design|distributed systems?|event[- ]driven|sharding|replication|rate limit\w*|idempoten\w*|post-?mortems?|outages?)\b/i,
  },
  {
    // Common words that only mean backend work in a backend setting.
    name: "backend-loose",
    tag: "Engineering",
    weight: 2,
    needsContext: true,
    pattern: /\b(apis?|rest apis?|architecture|scalab\w*|latency|throughput|performance|load balanc\w*|cach(e|es|ing)|queues?|consistency|javascript)\b/i,
  },
  {
    name: "infra",
    tag: "Engineering",
    weight: 2,
    pattern: /\b(docker|containers?|kubernetes|k8s|aws|lambda|serverless|devops|terraform|ci\/cd|github actions|observability|opentelemetry|incidents?|sre|linux|nginx)\b/i,
  },
  {
    // New models, versions and how they compare: the thing not to miss.
    name: "ai-models",
    tag: "AI",
    weight: 3,
    pattern:
      /\b(gpt-?\d[\w.-]*|claude|gemini|gemma|llama|qwen|deepseek|mistral|grok|phi-\d|kimi|glm-?\d|open[- ]weights?|frontier models?|benchmarks?|new models?|model (release|launch)|lmarena|swe-bench)\b/i,
  },
  {
    name: "ai-dev",
    tag: "AI",
    weight: 2,
    pattern: /\b(llms?|ai agents?|agentic|coding (assistants?|agents?)|copilot|cursor|mcp|model context protocol|rag|inference|fine-?tun\w*|embeddings?|openai|anthropic|hugging ?face)\b/i,
  },
  {
    name: "security",
    tag: "Security",
    weight: 2,
    pattern: /\b(vulnerabilit(y|ies)|cve-\d+-\d+|breach(es)?|supply[- ]chain|malware|exploit(s|ed)?|zero[- ]day|ransomware)\b/i,
  },
  {
    name: "career",
    tag: "Career",
    weight: 2,
    pattern: /\b(layoffs?|laid off|hiring|job market|tech jobs|interviews?|interviewing|salar(y|ies)|recruit\w*)\b/i,
  },
  {
    name: "industry",
    tag: "Industry",
    weight: 1,
    pattern: /\b(acquires?|acquisition|funding|raises \$|ipo|open[- ]source|licen[cs]e|pricing|antitrust)\b/i,
  },
];

/** Frontend and mobile stories: not your field, unless the title is also about the backend. */
const OFF_FIELD = /\b(android|ios|iphone|ipad|swift(ui)?|kotlin|jetpack|react native|flutter|css|tailwind|frontend|front-end|browser extensions?|chrome extensions?|figma|ui kit)\b/i;
const OFF_FIELD_PENALTY = 6;

const RELEASE_BASE = 4;
/** Hacker News stories this popular get in on points alone, below topic matches. */
const HN_STANDALONE_POINTS = 600;

/**
 * Per-source nudge. dev.to and AWS post many small tutorials and
 * announcements a day; AI labs and the news sites should usually win a tie.
 */
export const SOURCE_WEIGHT: Record<string, number> = {
  "dev.to": -5,
  "AWS What's New": -3,
  InfoQ: 1,
  "The New Stack": 1,
  Lobsters: 1,
  OpenAI: 2,
  "Google DeepMind": 2,
  "Simon Willison": 2,
};

/** Tag order when a title matches several topics: the rarer, more urgent tag wins. */
const TAG_PRIORITY: Tag[] = ["Security", "Career", "AI", "Industry", "Engineering"];

export function scoreArticle(article: Article): Ranked {
  const inContext = BACKEND_CONTEXT.test(`${article.title} ${article.excerpt}`);
  const hits: { name: string; points: number }[] = [];
  const titleTopics: string[] = [];
  for (const topic of TOPICS) {
    if (topic.needsContext && !inContext) continue;
    if (topic.pattern.test(article.title)) {
      hits.push({ name: topic.name, points: topic.weight * 3 });
      titleTopics.push(topic.name);
    } else if (topic.pattern.test(article.excerpt)) {
      hits.push({ name: topic.name, points: topic.weight });
    }
  }
  hits.sort((a, b) => b.points - a.points);
  let score = hits.reduce((sum, hit) => sum + hit.points, 0);

  if (score > 0) score += SOURCE_WEIGHT[article.source] ?? 0;
  if (OFF_FIELD.test(article.title) && !BACKEND_CONTEXT.test(article.title)) score -= OFF_FIELD_PENALTY;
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
    titleTopics,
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

const sameStory = (a: string, b: string) => titleSimilarity(a, b) >= 0.6 || sameVersion(a, b);

export function dedupe(stories: Ranked[]): Ranked[] {
  const out: Ranked[] = [];
  const byUrl = new Map<string, number>();
  for (const story of stories) {
    const key = normaliseUrl(story.url);
    let at = byUrl.get(key);
    if (at == null) at = out.findIndex((other) => sameStory(other.title, story.title));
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

export type PickOptions = { count?: number; perSource?: number; releases?: number; minScore?: number };

/** Aggregators carry many sites' stories, so they may fill more of the shortlist. */
const AGGREGATOR_LIMIT: Record<string, number> = { "Hacker News": 12, Lobsters: 6 };

/** "Node.js 27.0.0-alpha" from the Node.js blog is as much a pre-release as one from GitHub. */
const isPrereleasePost = (a: Article) => (a.isRelease || a.source === "Node.js Blog") && /\d+\.\d+/.test(a.title) && isPrerelease(a.title);

/**
 * Best field and AI stories first, with no source crowding out the rest.
 * General news (big tech, games) never competes here.
 */
export function pick(
  articles: Article[],
  { count = 35, perSource = 4, releases = 2, minScore = 0.1 }: PickOptions = {},
): Ranked[] {
  const ranked = dedupe(articles.filter((a) => a.kind !== "general" && looksEnglish(a) && !isPrereleasePost(a)).map(scoreArticle))
    .filter((story) => story.score >= minScore)
    .sort((a, b) => b.score - a.score || (b.points ?? 0) - (a.points ?? 0));
  const perSourceCount = new Map<string, number>();
  let releaseCount = 0;
  const chosen: Ranked[] = [];
  for (const story of ranked) {
    if (chosen.length >= count) break;
    const used = perSourceCount.get(story.source) ?? 0;
    if (used >= (AGGREGATOR_LIMIT[story.source] ?? perSource)) continue;
    if (story.isRelease && releaseCount >= releases) continue;
    perSourceCount.set(story.source, used + 1);
    if (story.isRelease) releaseCount += 1;
    chosen.push(story);
  }
  return chosen;
}

/** Two headlines about the same event, worded differently by two outlets. */
export function sameEvent(a: string, b: string): boolean {
  if (sameStory(a, b)) return true;
  const wa = stemmedWords(a);
  const wb = stemmedWords(b);
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared += 1;
  return shared >= 2 && shared / (wa.size + wb.size - shared) >= 0.34;
}

/** Hacker News points that make a story big on their own. */
const BIG_POINTS = 300;

type Cluster = { lead: Article; outlets: Set<string>; hosts: Set<string>; points: Article | null; members: Article[] };

/**
 * The publisher behind a story: its site, so TechCrunch's two feeds count once
 * and a Hacker News post linking to The Verge counts as The Verge.
 */
export function publisher(article: Article): string | null {
  try {
    const host = new URL(article.url).hostname.replace(/^(www|feeds|blog)\./, "");
    return /(^|\.)(ycombinator\.com|lobste\.rs)$/.test(host) ? null : host;
  } catch {
    return null;
  }
}

/** "TechCrunch AI" and "TechCrunch" are one outlet on the card. */
const outletName = (source: string) => source.replace(/ AI$/, "");

/**
 * Stories everyone will be talking about: run by two or more outlets, or very
 * popular on Hacker News. Stories already in `exclude` (your field and AI
 * candidates) are left out, so nothing shows twice.
 */
export function bigStories(
  articles: Article[],
  exclude: Ranked[],
  { count = 15, minOutlets = 2, minPoints = BIG_POINTS } = {},
): BigStory[] {
  const clusters: Cluster[] = [];
  for (const article of articles.filter(looksEnglish)) {
    // dev.to is a blog platform, not an outlet: many posts on a topic don't make it news.
    if (article.source === "dev.to" || article.isRelease) continue;
    const cluster = clusters.find((c) => c.members.some((m) => sameEvent(m.title, article.title)));
    const hn = article.points != null ? article : null;
    const host = publisher(article);
    if (cluster) {
      cluster.members.push(article);
      cluster.outlets.add(outletName(article.source));
      if (host) cluster.hosts.add(host);
      if (hn && (hn.points ?? 0) > (cluster.points?.points ?? -1)) cluster.points = hn;
      // An outlet's article makes a better lead than a bare link post: it has an excerpt.
      if (!cluster.lead.excerpt && article.excerpt) cluster.lead = article;
    } else {
      clusters.push({ lead: article, outlets: new Set([outletName(article.source)]), hosts: new Set(host ? [host] : []), points: hn, members: [article] });
    }
  }
  const excluded = (c: Cluster) =>
    exclude.some((e) => c.members.some((m) => normaliseUrl(m.url) === normaliseUrl(e.url) || sameStory(m.title, e.title)));

  return clusters
    .filter((c) => (c.hosts.size >= minOutlets || (c.points?.points ?? 0) >= minPoints) && !excluded(c))
    .sort((a, b) => b.hosts.size - a.hosts.size || (b.points?.points ?? 0) - (a.points?.points ?? 0))
    .slice(0, count)
    .map((c) => ({
      ...scoreArticle(c.lead),
      points: c.points?.points,
      comments: c.points?.comments,
      commentsUrl: c.points?.commentsUrl,
      outlets: [...c.outlets],
    }));
}

export function defaultTag(story: Ranked): Tag {
  if (story.isRelease) return "Release";
  const tags = new Set(TOPICS.filter((t) => story.titleTopics.includes(t.name)).map((t) => t.tag));
  const fromTitle = TAG_PRIORITY.find((tag) => tags.has(tag));
  if (fromTitle) return fromTitle;
  const first = TOPICS.find((topic) => topic.name === story.topics[0]);
  return first?.tag ?? "Industry";
}
