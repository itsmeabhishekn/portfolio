/**
 * Web search through Tavily's API (1,000 free searches a month). Used once per
 * company to find its website and any hiring address published with it.
 */
export type SearchHit = { url: string; text: string };
export type WebSearch = (query: string) => Promise<SearchHit[]>;

export class SearchUnavailableError extends Error {}

export function createTavilySearch(apiKey: string, fetchImpl: typeof fetch = fetch): WebSearch {
  let stopped: SearchUnavailableError | null = null;
  return async (query) => {
    // Out of credits or a wrong key: every later search would fail the same way.
    if (stopped) throw stopped;
    const res = await fetchImpl("https://api.tavily.com/search", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        query,
        search_depth: "basic",
        max_results: 10,
        country: "india",
        exclude_domains: ["linkedin.com", "facebook.com", "instagram.com", "youtube.com"],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      const error = new SearchUnavailableError(`web search failed (${res.status})`);
      if (res.status >= 400 && res.status < 500 && res.status !== 400) stopped = error;
      throw error;
    }
    const data = (await res.json()) as { results?: { url?: string; title?: string; content?: string }[] };
    return (data.results ?? []).flatMap((r) => (r.url ? [{ url: r.url, text: `${r.title ?? ""}\n${r.content ?? ""}` }] : []));
  };
}
