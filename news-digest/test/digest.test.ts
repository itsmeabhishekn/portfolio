import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractJson, geminiJson, GeminiError } from "../src/gemini.ts";
import { dedupe, defaultTag, looksEnglish, pick, scoreArticle } from "../src/rank.ts";
import { parseFeed } from "../src/sources/feed.ts";
import { isPrerelease } from "../src/sources/index.ts";
import { itemRows } from "../src/store.ts";
import { applyDigestReply, plainItem, plainTldr } from "../src/summarize.ts";
import { clip, normaliseUrl, plainText } from "../src/text.ts";
import type { Article } from "../src/types.ts";

const article = (over: Partial<Article>): Article => ({
  title: "Something happened",
  url: `https://example.com/${Math.random()}`,
  source: "InfoQ",
  publishedAt: "2026-12-18T01:00:00Z",
  excerpt: "",
  ...over,
});

describe("feeds", () => {
  it("reads RSS 2.0 items and strips their HTML", () => {
    const xml = `<?xml version="1.0"?><rss><channel>
      <item><title>Kafka 5.0 &amp; more</title><link>https://a.example/kafka</link>
        <pubDate>Thu, 17 Dec 2026 10:00:00 GMT</pubDate>
        <description>&lt;p&gt;Brokers &lt;b&gt;faster&lt;/b&gt;&lt;/p&gt;</description></item>
      <item><title>No link</title></item>
    </channel></rss>`;
    const [item, ...rest] = parseFeed(xml, "InfoQ");
    assert.equal(rest.length, 0);
    assert.equal(item!.title, "Kafka 5.0 & more");
    assert.equal(item!.url, "https://a.example/kafka");
    assert.equal(item!.excerpt, "Brokers faster");
    assert.equal(item!.publishedAt, "2026-12-17T10:00:00.000Z");
  });

  it("reads Atom entries, preferring the alternate link", () => {
    const xml = `<feed xmlns="http://www.w3.org/2005/Atom"><entry>
      <title type="html">v1.2.3</title>
      <link rel="self" href="https://a.example/self"/><link rel="alternate" href="https://a.example/v1.2.3"/>
      <updated>2026-12-17T10:00:00Z</updated><content type="html">&lt;ul&gt;&lt;li&gt;Fix&lt;/li&gt;&lt;/ul&gt;</content>
    </entry></feed>`;
    const [entry] = parseFeed(xml, "GitHub Releases");
    assert.equal(entry!.title, "v1.2.3");
    assert.equal(entry!.url, "https://a.example/v1.2.3");
    assert.equal(entry!.excerpt, "Fix");
  });

  it("refuses something that is not a feed", () => {
    assert.throws(() => parseFeed("<html><body>hi</body></html>", "x"), /not an RSS or Atom feed/);
  });

  it("skips canary, beta and release-candidate builds", () => {
    for (const t of ["v16.1.0-canary.3", "v6.0.0-beta", "7.4.0-rc1", "Nightly build", "v5.8.0-rc.2"]) assert.ok(isPrerelease(t), t);
    for (const t of ["v22.12.0", "NestJS v12.7.3", "Redis 8.2.1"]) assert.ok(!isPrerelease(t), t);
  });
});

describe("text", () => {
  it("clips at a word boundary", () => {
    assert.equal(clip("one two three four", 10), "one two…");
    assert.equal(clip("short", 10), "short");
  });
  it("decodes double-escaped HTML", () => {
    assert.equal(plainText("&amp;lt;b&amp;gt;bold&amp;lt;/b&amp;gt; &amp;amp; more"), "bold & more");
  });
  it("normalises tracking params, www and trailing slashes", () => {
    assert.equal(normaliseUrl("http://www.a.example/post/?utm_source=x&id=2#top"), "https://a.example/post/?id=2");
    assert.equal(normaliseUrl("https://a.example/post/"), "https://a.example/post");
  });
});

describe("ranking", () => {
  it("scores backend topics in the title highest", () => {
    const kafka = scoreArticle(article({ title: "Kafka 5.0 drops ZooKeeper for good" }));
    const excerptOnly = scoreArticle(article({ title: "Weekly roundup", excerpt: "Also: Kafka news" }));
    const offTopic = scoreArticle(article({ title: "A new bakery opens downtown" }));
    assert.ok(kafka.score > excerptOnly.score);
    assert.equal(offTopic.score, 0);
  });

  it("lets very popular Hacker News stories in, below topic matches", () => {
    const popular = scoreArticle(article({ title: "A new bakery opens", source: "Hacker News", points: 900 }));
    const quiet = scoreArticle(article({ title: "A new bakery opens", source: "Hacker News", points: 100 }));
    assert.ok(popular.score > 0);
    assert.equal(quiet.score, 0);
  });

  it("tags security and career stories before general engineering", () => {
    assert.equal(defaultTag(scoreArticle(article({ title: "Node.js fixes a critical vulnerability" }))), "Security");
    assert.equal(defaultTag(scoreArticle(article({ title: "Big tech layoffs hit backend teams" }))), "Career");
    assert.equal(defaultTag(scoreArticle(article({ title: "Postgres 19 speeds up joins" }))), "Engineering");
    assert.equal(defaultTag(scoreArticle(article({ title: "NestJS v12", isRelease: true }))), "Release");
  });

  it("merges the same story from two sources and keeps the Hacker News numbers", () => {
    const merged = dedupe([
      scoreArticle(article({ title: "Redis 9 adds vector sets", url: "https://redis.io/blog/9?utm_source=hn", source: "Hacker News", points: 300, comments: 120 })),
      scoreArticle(article({ title: "Redis 9 adds vector sets", url: "https://www.redis.io/blog/9/", source: "InfoQ", excerpt: "Details" })),
      scoreArticle(article({ title: "Node.js 26.15.1 fixes JSON.parse", source: "Hacker News", points: 200 })),
      scoreArticle(article({ title: "Node.js 2026-12-17, Version 26.15.1 (LTS)", source: "GitHub Releases", isRelease: true })),
    ]);
    assert.equal(merged.length, 2);
    assert.equal(merged[0]!.points, 300);
    assert.equal(merged[0]!.excerpt, "Details");
  });

  it("caps stories per source and releases", () => {
    const topics = ["Kafka brokers", "Redis clusters", "Postgres vacuum", "GraphQL caching", "Docker builds", "Kubernetes autoscaling"];
    const many = topics.map((topic) => article({ title: `Tuning ${topic}`, source: "InfoQ" }));
    const releases = ["NestJS v12.0.0", "Node.js v26.0.0", "TypeScript v7.0.0", "Bun v2.0.0"].map((title) =>
      article({ title, source: "GitHub Releases", isRelease: true }),
    );
    const chosen = pick([...many, ...releases], { count: 10, perSource: 3, releases: 2 });
    assert.equal(chosen.filter((s) => s.source === "InfoQ").length, 3);
    assert.equal(chosen.filter((s) => s.isRelease).length, 2);
  });

  it("skips posts that are clearly not in English", () => {
    assert.ok(!looksEnglish(article({ title: "Proxy-Diagnostik direkt in Claude", excerpt: "Ein Server mit Node.js und für die Praxis" })));
    assert.ok(looksEnglish(article({ title: "How we cut Kafka latency", excerpt: "This is the story of the migration" })));
  });
});

describe("AI reply", () => {
  const stories = [
    scoreArticle(article({ title: "Kafka 5.0 drops ZooKeeper", excerpt: "KRaft only." })),
    scoreArticle(article({ title: "NestJS v12.7.3", isRelease: true, excerpt: "Bug fixes." })),
  ];

  it("applies a good reply and checks every field", () => {
    const { tldr, items, written } = applyDigestReply(stories, {
      tldr: "Kafka finished its move to KRaft.",
      items: [
        {
          id: "s1",
          summary: "Kafka 5.0 removes ZooKeeper.",
          why_it_matters: "Fewer moving parts.",
          interview_angle: "I'd mention KRaft simplifies ops.",
          tag: "Not a tag",
          terms: [{ term: "KRaft", explanation: "Kafka's built-in consensus." }, { term: "" }, "junk"],
        },
        { id: "s2", summary: "Patch release.", tag: "AI" },
      ],
    });
    assert.equal(written, 2);
    assert.equal(tldr, "Kafka finished its move to KRaft.");
    assert.equal(items[0]!.tag, "Engineering"); // bad tag: falls back to the ranking's tag
    assert.deepEqual(items[0]!.terms, [{ term: "KRaft", explanation: "Kafka's built-in consensus." }]);
    assert.equal(items[1]!.tag, "Release"); // a release stays a release
  });

  it("keeps the no-AI version of a story the reply leaves out", () => {
    const { items, written, tldr } = applyDigestReply(stories, { items: [{ id: "s9", summary: "Wrong id" }] });
    assert.equal(written, 0);
    assert.equal(items[0]!.summary, "KRaft only.");
    assert.equal(tldr, plainTldr(stories));
  });

  it("finds JSON inside a code fence", () => {
    assert.deepEqual(extractJson('Here:\n```json\n{"a": 1}\n```'), { a: 1 });
    assert.throws(() => extractJson("no json here"), GeminiError);
  });
});

describe("gemini", () => {
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

  it("retries once on a rate limit, then reads the text parts", async () => {
    const calls: RequestInit[] = [];
    const responses = [
      reply({ error: "slow down" }, 429),
      reply({ candidates: [{ content: { parts: [{ text: "thinking", thought: true }, { text: '{"ok":' }, { text: "true}" }] } }] }),
    ];
    const result = await geminiJson(
      { apiKey: "k", model: "m", sleep: async () => {}, fetchImpl: (async (_url: string, init: RequestInit) => (calls.push(init), responses.shift()!)) as typeof fetch },
      "system",
      "prompt",
    );
    assert.deepEqual(result, { ok: true });
    assert.equal(calls.length, 2);
    assert.equal(new Headers(calls[0]!.headers).get("x-goog-api-key"), "k");
  });

  it("reports a blocked prompt", async () => {
    await assert.rejects(
      geminiJson({ apiKey: "k", fetchImpl: (async () => reply({ promptFeedback: { blockReason: "SAFETY" } })) as typeof fetch }, "s", "p"),
      /prompt blocked: SAFETY/,
    );
  });

  it("does not retry a bad request", async () => {
    let n = 0;
    await assert.rejects(
      geminiJson({ apiKey: "k", sleep: async () => {}, fetchImpl: (async () => (n++, reply({ error: "bad" }, 400))) as typeof fetch }, "s", "p"),
      /HTTP 400/,
    );
    assert.equal(n, 1);
  });
});

describe("store rows", () => {
  it("numbers stories from 1 and sends nulls for missing numbers", () => {
    const item = plainItem(scoreArticle(article({ title: "Kafka 5.0", excerpt: "x" })));
    const [row] = itemRows({ day: "2026-12-18", tldr: "t", aiModel: null, items: [item] });
    assert.equal(row!.rank, 1);
    assert.equal(row!.points, null);
    assert.equal(row!.tag, "Engineering");
  });
});
