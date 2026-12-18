import { describeError } from "../http.ts";
import type { Article, Fetcher, FeedKind } from "../types.ts";
import { parseFeed } from "./feed.ts";
import { hackerNews } from "./hacker-news.ts";
import { isPrerelease } from "./prerelease.ts";

export { isPrerelease };

/** News sites, blogs and labs. One request each per run. */
export const FEEDS: { source: string; url: string; kind: FeedKind }[] = [
  // Your field: engineering news and blogs.
  { source: "InfoQ", url: "https://feed.infoq.com/", kind: "field" },
  { source: "The New Stack", url: "https://thenewstack.io/feed/", kind: "field" },
  { source: "Cloudflare Blog", url: "https://blog.cloudflare.com/rss/", kind: "field" },
  { source: "Netflix Tech Blog", url: "https://netflixtechblog.com/feed", kind: "field" },
  { source: "GitHub Blog", url: "https://github.blog/feed/", kind: "field" },
  { source: "AWS What's New", url: "https://aws.amazon.com/about-aws/whats-new/recent/feed/", kind: "field" },
  { source: "Node.js Blog", url: "https://nodejs.org/en/feed/blog.xml", kind: "field" },
  { source: "dev.to", url: "https://dev.to/feed/tag/node", kind: "field" },
  { source: "dev.to", url: "https://dev.to/feed/tag/backend", kind: "field" },
  { source: "dev.to", url: "https://dev.to/feed/tag/systemdesign", kind: "field" },
  // Reddit refuses requests from cloud servers, so Lobsters stands in for it.
  { source: "Lobsters", url: "https://lobste.rs/rss", kind: "field" },
  // AI: the labs themselves, and the people who test new models on day one.
  // Anthropic, Mistral and Meta publish no feed; their launches reach these within hours.
  { source: "OpenAI", url: "https://openai.com/news/rss.xml", kind: "ai" },
  { source: "Google DeepMind", url: "https://deepmind.google/blog/rss.xml", kind: "ai" },
  { source: "Google AI Blog", url: "https://blog.google/technology/ai/rss/", kind: "ai" },
  { source: "Hugging Face", url: "https://huggingface.co/blog/feed.xml", kind: "ai" },
  { source: "Simon Willison", url: "https://simonwillison.net/atom/everything/", kind: "ai" },
  { source: "Latent Space", url: "https://www.latent.space/feed", kind: "ai" },
  { source: "The Decoder", url: "https://the-decoder.com/feed/", kind: "ai" },
  { source: "TechCrunch AI", url: "https://techcrunch.com/category/artificial-intelligence/feed/", kind: "ai" },
  { source: "The Verge AI", url: "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml", kind: "ai" },
  // Talk of the day: big tech, gadgets, games and markets.
  { source: "Ars Technica", url: "https://feeds.arstechnica.com/arstechnica/index", kind: "general" },
  { source: "The Verge", url: "https://www.theverge.com/rss/index.xml", kind: "general" },
  { source: "Engadget", url: "https://www.engadget.com/rss.xml", kind: "general" },
  { source: "Wired", url: "https://www.wired.com/feed/rss", kind: "general" },
  { source: "TechCrunch", url: "https://techcrunch.com/feed/", kind: "general" },
  { source: "IGN", url: "https://feeds.feedburner.com/ign/games-all", kind: "general" },
  { source: "GameSpot", url: "https://www.gamespot.com/feeds/game-news", kind: "general" },
  { source: "Polygon", url: "https://www.polygon.com/rss/index.xml", kind: "general" },
];

/** Projects whose stable releases are worth a line. GitHub serves each as an Atom feed. */
export const RELEASES: { name: string; repo: string }[] = [
  { name: "Node.js", repo: "nodejs/node" },
  { name: "NestJS", repo: "nestjs/nest" },
  { name: "TypeScript", repo: "microsoft/TypeScript" },
  { name: "Next.js", repo: "vercel/next.js" },
  { name: "Redis", repo: "redis/redis" },
  { name: "Docker Compose", repo: "docker/compose" },
  { name: "Supabase CLI", repo: "supabase/cli" },
  { name: "Bun", repo: "oven-sh/bun" },
];


/**
 * A release of the project itself: has a version number and no "pkg/" prefix.
 * Monorepos also publish sub-packages ("vscode-typescript/v1.1.0", "@next/swc").
 */
export function isMainRelease(title: string): boolean {
  return /\d+\.\d+/.test(title) && !/(^|\s)@?[\w.-]+\/v?\d/.test(title) && !title.startsWith("@");
}

export type SourceReport = { name: string; count: number; error?: string };

/**
 * Every source, in parallel. One failing source is reported and skipped, so a
 * blocked feed never stops the digest.
 */
export async function collect(http: Fetcher, since: Date): Promise<{ articles: Article[]; report: SourceReport[] }> {
  const jobs: { name: string; run: () => Promise<Article[]> }[] = [
    { name: "Hacker News", run: () => hackerNews(http, since) },
    ...FEEDS.map((feed) => ({
      name: `${feed.source} (${feed.url})`,
      run: async () => parseFeed(await http.text(feed.url), feed.source, feed.kind),
    })),
    ...RELEASES.map((project) => ({
      name: `${project.name} releases`,
      run: async () => {
        const entries = parseFeed(await http.text(`https://github.com/${project.repo}/releases.atom`), "GitHub Releases", "field");
        return entries
          .filter((entry) => isMainRelease(entry.title) && !isPrerelease(entry.title) && !isPrerelease(entry.url))
          .map((entry) => ({
            ...entry,
            title: entry.title.toLowerCase().includes(project.name.toLowerCase()) ? entry.title : `${project.name} ${entry.title}`,
            isRelease: true,
          }));
      },
    })),
  ];

  const settled = await Promise.allSettled(jobs.map((job) => job.run()));
  const articles: Article[] = [];
  const report: SourceReport[] = [];
  settled.forEach((result, i) => {
    const name = jobs[i]!.name;
    if (result.status === "fulfilled") {
      const fresh = result.value.filter((a) => a.publishedAt && Date.parse(a.publishedAt) >= since.getTime());
      articles.push(...fresh);
      report.push({ name, count: fresh.length });
    } else {
      report.push({ name, count: 0, error: describeError(result.reason) });
    }
  });
  return { articles, report };
}
