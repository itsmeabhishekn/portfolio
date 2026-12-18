import { clip, plainText } from "../text.ts";
import type { Article, Fetcher } from "../types.ts";

type Hit = {
  objectID: string;
  title: string | null;
  url: string | null;
  points: number | null;
  num_comments: number | null;
  created_at: string;
  story_text?: string | null;
};

/** Stories with at least this many points, so only ones people found worth reading. */
const MIN_POINTS = 40;

/** Front-page-worthy Hacker News stories since `since`, from the Algolia API. */
export async function hackerNews(http: Fetcher, since: Date): Promise<Article[]> {
  const after = Math.floor(since.getTime() / 1000);
  const url =
    "https://hn.algolia.com/api/v1/search?tags=story&hitsPerPage=200" +
    `&numericFilters=${encodeURIComponent(`created_at_i>${after},points>${MIN_POINTS}`)}`;
  const { hits } = await http.json<{ hits: Hit[] }>(url);
  const out: Article[] = [];
  for (const hit of hits) {
    if (!hit.title) continue;
    const commentsUrl = `https://news.ycombinator.com/item?id=${hit.objectID}`;
    out.push({
      title: hit.title,
      // Ask HN and Show HN posts without a link point at the discussion.
      url: hit.url || commentsUrl,
      source: "Hacker News",
      kind: "field",
      publishedAt: hit.created_at,
      excerpt: clip(plainText(hit.story_text ?? ""), 500),
      points: hit.points ?? 0,
      comments: hit.num_comments ?? 0,
      commentsUrl,
    });
  }
  return out;
}
