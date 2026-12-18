import { describeError } from "../http.ts";
import type { Article, Fetcher } from "../types.ts";
import { parseFeed } from "./feed.ts";
import { hackerNews } from "./hacker-news.ts";

/** Engineering news and blogs. One request each per run. */
export const FEEDS: { source: string; url: string }[] = [
  { source: "InfoQ", url: "https://feed.infoq.com/" },
  { source: "The New Stack", url: "https://thenewstack.io/feed/" },
  { source: "Cloudflare Blog", url: "https://blog.cloudflare.com/rss/" },
  { source: "Netflix Tech Blog", url: "https://netflixtechblog.com/feed" },
  { source: "GitHub Blog", url: "https://github.blog/feed/" },
  { source: "AWS What's New", url: "https://aws.amazon.com/about-aws/whats-new/recent/feed/" },
  { source: "Node.js Blog", url: "https://nodejs.org/en/feed/blog.xml" },
  { source: "dev.to", url: "https://dev.to/feed/tag/node" },
  { source: "dev.to", url: "https://dev.to/feed/tag/backend" },
  { source: "dev.to", url: "https://dev.to/feed/tag/systemdesign" },
  // Reddit refuses requests from cloud servers, so Lobsters stands in for it.
  { source: "Lobsters", url: "https://lobste.rs/rss" },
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

/** Canary, nightly, beta and release-candidate builds are noise for a daily read. */
export function isPrerelease(title: string): boolean {
  return /\b(canary|nightly|alpha|beta|rc|preview|dev|insiders)\b|-rc\.?\d|-(alpha|beta)\b/i.test(title);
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
      run: async () => parseFeed(await http.text(feed.url), feed.source),
    })),
    ...RELEASES.map((project) => ({
      name: `${project.name} releases`,
      run: async () => {
        const entries = parseFeed(await http.text(`https://github.com/${project.repo}/releases.atom`), "GitHub Releases");
        return entries
          .filter((entry) => !isPrerelease(entry.title) && !isPrerelease(entry.url))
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
