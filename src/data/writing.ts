/**
 * Long-form engineering write-ups, at /writing/<slug>/. The text of each lives
 * in src/content/writing/<slug>.tsx; this file holds what lists and metadata need.
 *
 * Same rule as the case studies: every number is checkable in this repository.
 */

export type Article = {
  slug: string;
  title: string;
  /** One or two sentences: shown in lists, the meta description and link previews. */
  summary: string;
  /** ISO date, YYYY-MM-DD. */
  published: string;
  readingMinutes: number;
  tags: string[];
};

export const articles: Article[] = [
  {
    slug: "monitoring-with-opentelemetry-and-grafana",
    title: "Monitoring a serverless side project for $0 with OpenTelemetry and Grafana Cloud",
    summary:
      "My job crawler, news digest and email sender run on GitHub Actions and Supabase, with no server to watch. How I gave them logs, metrics, ten alert rules and uptime checks without adding one, and what broke on the way.",
    published: "2026-12-20",
    readingMinutes: 14,
    tags: ["OpenTelemetry", "Grafana", "Prometheus", "Loki", "GitHub Actions", "Supabase"],
  },
];

export function articleBySlug(slug: string): Article | undefined {
  return articles.find((article) => article.slug === slug);
}

export const articlePath = (slug: string) => `/writing/${slug}/`;

/** "20 December 2026", the same on the server and in every browser. */
export function formatDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
