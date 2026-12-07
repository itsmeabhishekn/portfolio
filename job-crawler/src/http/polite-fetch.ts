import robotsParser from "robots-parser";
import { HttpError, RobotsDisallowedError, type Fetcher } from "../types.ts";

export const BOT_NAME = "job-tracker-bot";

export function userAgent(contact = process.env.CRAWL_CONTACT): string {
  const where = contact?.trim() || "personal job search, low volume";
  return `Mozilla/5.0 (compatible; ${BOT_NAME}/1.0; +${where})`;
}

type Options = {
  /** Minimum gap between two requests to the same domain. */
  minGapMs?: number;
  timeoutMs?: number;
  userAgent?: string;
  /** Injected in tests. */
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
};

type Robots = { isAllowed(url: string, ua?: string): boolean | undefined };

const MULTI_PART_TLDS = new Set(["co.in", "org.in", "net.in", "co.uk", "com.au", "co.jp"]);

/** example.co.in for jobs.example.co.in; rate limits are per domain, not host. */
export function rateLimitKey(url: string): string {
  const host = new URL(url).hostname.toLowerCase();
  const parts = host.split(".");
  if (parts.length <= 2) return host;
  const lastTwo = parts.slice(-2).join(".");
  return MULTI_PART_TLDS.has(lastTwo) ? parts.slice(-3).join(".") : lastTwo;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createPoliteFetcher(options: Options = {}): Fetcher & {
  blockedHosts: Set<string>;
  requestCount: () => number;
} {
  const minGapMs = options.minGapMs ?? 2_000;
  // Big job boards (e.g. Paytm on Lever) return a few MB of JSON.
  const timeoutMs = options.timeoutMs ?? 60_000;
  const ua = options.userAgent ?? userAgent();
  const doFetch = options.fetchImpl ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? Date.now;

  // Per-domain queue: each request waits for the previous one plus the gap.
  const queues = new Map<string, Promise<void>>();
  const lastAt = new Map<string, number>();
  const robotsCache = new Map<string, Promise<Robots | null>>();
  const blockedHosts = new Set<string>();
  let count = 0;

  async function slot(url: string): Promise<void> {
    const key = rateLimitKey(url);
    const previous = queues.get(key) ?? Promise.resolve();
    let release!: () => void;
    const mine = new Promise<void>((resolve) => (release = resolve));
    queues.set(key, previous.then(() => mine));
    await previous;
    const wait = (lastAt.get(key) ?? 0) + minGapMs - now();
    if (wait > 0) await sleep(wait);
    lastAt.set(key, now());
    // Let the next request in line start counting its gap from now.
    release();
  }

  async function rawGet(url: string, headers: Record<string, string>): Promise<Response> {
    await slot(url);
    count += 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await doFetch(url, {
        headers: { "User-Agent": ua, ...headers },
        redirect: "follow",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  function loadRobots(origin: string): Promise<Robots | null> {
    let cached = robotsCache.get(origin);
    if (!cached) {
      cached = (async () => {
        const robotsUrl = `${origin}/robots.txt`;
        try {
          const res = await rawGet(robotsUrl, { Accept: "text/plain" });
          if (res.status >= 400 && res.status < 500) return null; // no robots.txt: allowed
          if (!res.ok) {
            // Server error: be conservative and treat the whole site as off limits.
            return { isAllowed: () => false };
          }
          return robotsParser(robotsUrl, await res.text());
        } catch {
          return { isAllowed: () => false };
        }
      })();
      robotsCache.set(origin, cached);
    }
    return cached;
  }

  async function get(
    url: string,
    init: { headers?: Record<string, string>; accept?: string } = {},
  ): Promise<Response> {
    const parsed = new URL(url);
    if (blockedHosts.has(parsed.hostname)) {
      throw new HttpError(url, 403);
    }
    const robots = await loadRobots(parsed.origin);
    if (robots && robots.isAllowed(url, BOT_NAME) === false) {
      throw new RobotsDisallowedError(url);
    }

    const headers = {
      Accept: init.accept ?? "text/html,application/json;q=0.9,*/*;q=0.8",
      ...init.headers,
    };

    let res = await rawGet(url, headers);
    if (res.status === 429 || res.status === 503) {
      // One polite retry, honouring Retry-After up to 30 s.
      const retryAfter = Number(res.headers.get("retry-after"));
      await sleep(Math.min(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 10_000, 30_000));
      res = await rawGet(url, headers);
    }
    if (res.status === 403 || res.status === 429) {
      // The site is blocking us. Stop asking it for the rest of the run.
      blockedHosts.add(parsed.hostname);
    }
    if (!res.ok) throw new HttpError(url, res.status);
    return res;
  }

  return {
    blockedHosts,
    requestCount: () => count,
    get,
    async text(url, init) {
      const res = await get(url, init);
      return res.text();
    },
    async json<T>(url: string, init?: { headers?: Record<string, string> }) {
      const res = await get(url, { ...init, accept: "application/json" });
      return (await res.json()) as T;
    },
  };
}
