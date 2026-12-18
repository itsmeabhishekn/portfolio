import type { Fetcher } from "./types.ts";

export const USER_AGENT = "Mozilla/5.0 (compatible; news-digest-bot/1.0; personal reading list, one run a day)";

export class HttpError extends Error {
  constructor(
    readonly url: string,
    readonly status: number,
  ) {
    super(`HTTP ${status} for ${url}`);
  }
}

/**
 * Feeds and public APIs only, one request each per run, so a timeout and a
 * clear User-Agent are all the politeness needed.
 */
export function createFetcher({ timeoutMs = 20_000, fetchImpl = fetch } = {}): Fetcher {
  async function get(url: string, accept: string): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, {
        headers: { "User-Agent": USER_AGENT, Accept: accept },
        redirect: "follow",
        signal: controller.signal,
      });
      if (!res.ok) throw new HttpError(url, res.status);
      return res;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async text(url, accept = "application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.5") {
      return (await get(url, accept)).text();
    },
    async json<T>(url: string) {
      return (await (await get(url, "application/json")).json()) as T;
    },
  };
}

export function describeError(error: unknown): string {
  if (error instanceof Error) return error.name === "AbortError" ? "timed out" : error.message;
  return String(error);
}
