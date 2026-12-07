import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createPoliteFetcher, rateLimitKey, userAgent } from "../src/http/polite-fetch.ts";
import { HttpError, RobotsDisallowedError } from "../src/types.ts";

/** Fake clock + fetch: records when each URL was requested. */
function harness(routes: Record<string, { status: number; body?: string }>) {
  let clock = 0;
  const calls: { url: string; at: number; ua: string | null }[] = [];
  const http = createPoliteFetcher({
    minGapMs: 2_000,
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
    },
    fetchImpl: (async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, at: clock, ua: new Headers(init?.headers).get("user-agent") });
      const route = routes[url] ?? { status: 404 };
      return new Response(route.body ?? "", { status: route.status });
    }) as typeof fetch,
  });
  return { http, calls };
}

describe("polite fetch", () => {
  it("rate-limits per domain to one request every 2 s", async () => {
    const { http, calls } = harness({
      "https://a.example/robots.txt": { status: 404 },
      "https://a.example/1": { status: 200, body: "one" },
      "https://a.example/2": { status: 200, body: "two" },
      "https://jobs.a.example/3": { status: 200, body: "three" },
    });
    await Promise.all([http.text("https://a.example/1"), http.text("https://a.example/2")]);
    await http.text("https://jobs.a.example/3");
    const times = calls.filter((c) => !c.url.endsWith("robots.txt")).map((c) => c.at);
    for (let i = 1; i < times.length; i += 1) assert.ok(times[i] - times[i - 1] >= 2_000, `gap ${i}`);
  });

  it("sends an honest User-Agent", async () => {
    const { http, calls } = harness({ "https://a.example/x": { status: 200 } });
    await http.text("https://a.example/x");
    assert.match(calls[0].ua ?? "", /job-tracker-bot\/1\.0/);
    assert.match(userAgent("https://github.com/me"), /\+https:\/\/github\.com\/me/);
  });

  it("respects robots.txt", async () => {
    const { http, calls } = harness({
      "https://b.example/robots.txt": { status: 200, body: "User-agent: *\nDisallow: /private/\n" },
      "https://b.example/public": { status: 200, body: "ok" },
    });
    assert.equal(await http.text("https://b.example/public"), "ok");
    await assert.rejects(http.text("https://b.example/private/page"), RobotsDisallowedError);
    assert.ok(!calls.some((c) => c.url.includes("/private/")));
  });

  it("treats a robots.txt server error as 'keep out'", async () => {
    const { http } = harness({ "https://c.example/robots.txt": { status: 500 } });
    await assert.rejects(http.text("https://c.example/page"), RobotsDisallowedError);
  });

  it("stops asking a host that refuses us", async () => {
    const { http, calls } = harness({ "https://d.example/a": { status: 403 } });
    await assert.rejects(http.text("https://d.example/a"), HttpError);
    const before = calls.length;
    await assert.rejects(http.text("https://d.example/b"), HttpError);
    assert.equal(calls.length, before, "no further request to a blocked host");
  });

  it("groups subdomains for rate limits", () => {
    assert.equal(rateLimitKey("https://jobs.lever.co/x"), "lever.co");
    assert.equal(rateLimitKey("https://careers.acme.co.in/x"), "acme.co.in");
  });
});
