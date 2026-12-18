import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractJson, geminiJson, geminiJsonWithFallback, GeminiError } from "../src/gemini.ts";
import { bigStories, dedupe, defaultTag, looksEnglish, pick, publisher, sameEvent, scoreArticle } from "../src/rank.ts";
import { parseFeed } from "../src/sources/feed.ts";
import { isMainRelease, isPrerelease } from "../src/sources/index.ts";
import { coinPrices, modelRadar, splitName, trendingModels, type OpenRouterModel } from "../src/sources/radar.ts";
import { itemRows } from "../src/store.ts";
import { applyDigestReply, LIMITS, plainDigest, plainItem } from "../src/summarize.ts";
import { clip, normaliseUrl, plainText } from "../src/text.ts";
import type { Article, BigStory, Radar } from "../src/types.ts";

const article = (over: Partial<Article>): Article => ({
  title: "Something happened",
  url: `https://example.com/${Math.random()}`,
  source: "InfoQ",
  kind: "field",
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

  it("keeps the project's own releases, not its sub-packages", () => {
    for (const t of ["v22.12.0", "TypeScript 7.1", "2026-12-17, Version 26.15.1 'Lithium' (LTS), @RafaelGSS"]) assert.ok(isMainRelease(t), t);
    for (const t of ["vscode-typescript/v1.1.0", "@next/swc 16.1.0", "Weekly notes"]) assert.ok(!isMainRelease(t), t);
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

  it("counts loose words like API only in a backend setting", () => {
    assert.equal(scoreArticle(article({ title: "ML Kit Decisions API brings fast decisions to Android" })).score, 0);
    assert.ok(scoreArticle(article({ title: "Designing an API gateway for Node.js services" })).score > 10);
  });

  it("pushes frontend and mobile stories down", () => {
    const mobile = scoreArticle(article({ title: "Kotlin coroutines on Android with GraphQL" }));
    const backend = scoreArticle(article({ title: "GraphQL federation on the server" }));
    assert.ok(mobile.score < backend.score);
  });

  it("scores model launches as AI news", () => {
    const launch = scoreArticle(article({ title: "DeepSeek V4.1 Flash beats GPT-6 on benchmarks" }));
    assert.ok(launch.score >= 9);
    assert.equal(defaultTag(launch), "AI");
  });

  it("keeps general news out of the field shortlist, and Node.js alpha posts out entirely", () => {
    const chosen = pick([
      article({ title: "Kafka 5.0 released", source: "Hacker News", points: 200 }),
      article({ title: "Kafka-themed game tops charts", source: "IGN", kind: "general" }),
      article({ title: "Node.js 27.0.0-alpha.0.4.0 (Alpha)", source: "Node.js Blog" }),
    ]);
    assert.deepEqual(chosen.map((s) => s.title), ["Kafka 5.0 released"]);
  });

  it("skips posts that are clearly not in English", () => {
    assert.ok(!looksEnglish(article({ title: "Proxy-Diagnostik direkt in Claude", excerpt: "Ein Server mit Node.js und für die Praxis" })));
    assert.ok(looksEnglish(article({ title: "How we cut Kafka latency", excerpt: "This is the story of the migration" })));
  });
});

describe("AI judging", () => {
  const field = [
    scoreArticle(article({ title: "Kafka 5.0 drops ZooKeeper", excerpt: "KRaft only." })),
    scoreArticle(article({ title: "NestJS v12.7.3", isRelease: true, excerpt: "Bug fixes." })),
    scoreArticle(article({ title: "Mistral 5 Flash released", excerpt: "A new model." })),
    scoreArticle(article({ title: "TanStack Start 1.0 ships", excerpt: "A React framework." })),
  ];
  const talk: BigStory[] = [
    { ...scoreArticle(article({ title: "GTA 6 delayed to 2027", source: "IGN", kind: "general" })), outlets: ["IGN", "Polygon"] },
    { ...scoreArticle(article({ title: "A celebrity bought a phone", source: "The Verge", kind: "general" })), outlets: ["The Verge", "Wired"] },
  ];

  it("keeps only solid and big stories, and records why the rest were left out", () => {
    const judged = applyDigestReply(field, talk, 1, {
      tldr: "Kafka finished its move to KRaft.",
      field: [
        {
          id: "f1",
          verdict: "solid",
          section: "field",
          summary: "Kafka 5.0 removes ZooKeeper.",
          why_it_matters: "Fewer moving parts.",
          interview_angle: "I'd mention KRaft simplifies ops.",
          tag: "Not a tag",
          terms: [{ term: "KRaft", explanation: "Kafka's built-in consensus." }, { term: "" }, "junk"],
        },
        { id: "f2", verdict: "solid", summary: "Patch release.", tag: "AI" },
        { id: "f3", verdict: "solid", section: "ai", summary: "Mistral shipped Flash.", tag: "AI" },
        { id: "f4", verdict: "borderline", reason: "Frontend framework" },
      ],
      talk: [
        { id: "t1", verdict: "big", summary: "Rockstar delayed GTA 6.", why_it_matters: "Everyone was waiting.", tag: "Gaming" },
        { id: "t2", verdict: "skip", reason: "Not news" },
      ],
      models: [{ id: "m1", line: "A small fast model." }],
    });
    assert.equal(judged.written, 4);
    assert.deepEqual(
      judged.items.map((i) => [i.section, i.title]),
      [
        ["field", "Kafka 5.0 drops ZooKeeper"],
        ["field", "NestJS v12.7.3"],
        ["ai", "Mistral 5 Flash released"],
        ["talk", "GTA 6 delayed to 2027"],
      ],
    );
    assert.equal(judged.items[0]!.tag, "Engineering"); // bad tag: falls back to the ranking's tag
    assert.deepEqual(judged.items[0]!.terms, [{ term: "KRaft", explanation: "Kafka's built-in consensus." }]);
    assert.equal(judged.items[1]!.tag, "Release"); // a release stays a release, and stays in the field
    assert.equal(judged.items[3]!.tag, "Gaming");
    assert.deepEqual(
      judged.rejected.map((r) => [r.title, r.verdict, r.reason]),
      [
        ["TanStack Start 1.0 ships", "borderline", "Frontend framework"],
        ["A celebrity bought a phone", "skip", "Not news"],
      ],
    );
    assert.equal(judged.modelLines.get(0), "A small fast model.");
  });

  it("leaves out stories the reply skips or passes without a summary", () => {
    const judged = applyDigestReply(field, [], 0, { field: [{ id: "f1", verdict: "solid" }, { id: "f9", verdict: "solid", summary: "Wrong id" }] });
    assert.equal(judged.items.length, 0);
    assert.equal(judged.rejected.length, 4);
    assert.match(judged.tldr, /quiet day/);
  });

  it("caps each section and records the overflow", () => {
    const many = Array.from({ length: LIMITS.talk + 2 }, (_, i) => ({
      ...scoreArticle(article({ title: `Big story number ${i} about ${["chips", "games", "phones", "courts", "markets", "outages", "laws"][i]}` })),
      outlets: ["A", "B"],
    }));
    const judged = applyDigestReply([], many, 0, { talk: many.map((_, i) => ({ id: `t${i + 1}`, verdict: "big", summary: "Yes." })) });
    assert.equal(judged.items.length, LIMITS.talk);
    assert.equal(judged.rejected.filter((r) => r.verdict === "over limit").length, 2);
  });

  it("without AI, keeps only high keyword scores and very widely covered stories", () => {
    const strong = scoreArticle(article({ title: "Kafka and Redis outage post-mortem", source: "Hacker News", points: 400 }));
    const weak = scoreArticle(article({ title: "Weekly notes", excerpt: "some docker" }));
    const wide: BigStory = { ...scoreArticle(article({ title: "Chip ban", kind: "general" })), outlets: ["A", "B", "C"] };
    const narrow: BigStory = { ...scoreArticle(article({ title: "Phone case", kind: "general" })), outlets: ["A", "B"] };
    const { items, rejected } = plainDigest([strong, weak], [wide, narrow]);
    assert.deepEqual(items.map((i) => [i.section, i.title]), [["field", strong.title], ["talk", "Chip ban"]]);
    assert.deepEqual(rejected.map((r) => r.title), ["Weekly notes", "Phone case"]);
  });

  it("finds JSON inside a code fence", () => {
    assert.deepEqual(extractJson('Here:\n```json\n{"a": 1}\n```'), { a: 1 });
    assert.throws(() => extractJson("no json here"), GeminiError);
  });
});

describe("big stories", () => {
  it("counts publishers by site, not by feed", () => {
    assert.equal(publisher(article({ url: "https://www.techcrunch.com/2026/12/x" })), "techcrunch.com");
    assert.equal(publisher(article({ url: "https://news.ycombinator.com/item?id=1" })), null);
  });

  it("matches two outlets' headlines about the same event", () => {
    assert.ok(sameEvent("Rockstar delays GTA 6 to 2027", "GTA 6 delayed again, now 2027"));
    assert.ok(!sameEvent("Apple launches iPhone 19", "Nvidia earnings beat estimates"));
  });

  it("needs two publishers or a very popular post, and skips stories already shortlisted", () => {
    const gta = [
      article({ title: "Rockstar delays GTA 6 to 2027", url: "https://ign.com/gta", source: "IGN", kind: "general" }),
      article({ title: "GTA 6 delayed again, now 2027", url: "https://polygon.com/gta", source: "Polygon", kind: "general" }),
    ];
    const twoFeedsOneSite = [
      article({ title: "Startup raises seed round", url: "https://techcrunch.com/a", source: "TechCrunch", kind: "general" }),
      article({ title: "Startup raises seed round", url: "https://techcrunch.com/a", source: "TechCrunch AI", kind: "ai" }),
    ];
    const popular = article({ title: "A law passed", url: "https://law.example/x", source: "Hacker News", points: 900 });
    const shortlisted = article({ title: "Kafka 5.0 drops ZooKeeper", url: "https://kafka.example", source: "Hacker News", points: 900 });
    const stories = bigStories([...gta, ...twoFeedsOneSite, popular, shortlisted], [scoreArticle(shortlisted)]);
    assert.deepEqual(stories.map((s) => s.title), ["Rockstar delays GTA 6 to 2027", "A law passed"]);
    assert.deepEqual(stories[0]!.outlets, ["IGN", "Polygon"]);
  });
});

describe("radar", () => {
  const now = new Date("2026-12-18T12:00:00Z");
  const hoursAgo = (h: number) => Math.floor((now.getTime() - h * 3_600_000) / 1000);
  const model = (id: string, name: string, created: number, intelligence: number | null, coding: number | null = null): OpenRouterModel => ({
    id,
    name,
    created,
    description: "First sentence. Second sentence.",
    context_length: 1_000_000,
    pricing: { prompt: "0.00000008", completion: "0.00000024" },
    benchmarks: { artificial_analysis: { intelligence_index: intelligence, coding_agent_index: coding } },
  });
  const all = [
    model("lab/top", "Lab: Top Model", hoursAgo(500), 65, 58),
    model("lab/top:batch", "Lab: Top Model (batch)", hoursAgo(500), 65, 58),
    model("lab/second", "Lab: Second", hoursAgo(400), 60, 59),
    model("other/fresh", "Other: Fresh 1", hoursAgo(10), 40),
    model("other/old", "Other: Old", hoursAgo(60), 30),
  ];

  it("lists models from the last 48 hours with price, rank and first sentence", () => {
    const radar = modelRadar(all, now, null);
    assert.deepEqual(radar.newModels.map((m) => m.id), ["other/fresh"]);
    const fresh = radar.newModels[0]!;
    assert.equal(fresh.maker, "Other");
    assert.equal(fresh.priceIn, 0.08);
    assert.equal(fresh.priceOut, 0.24);
    assert.equal(fresh.rank, 3);
    assert.equal(fresh.line, "First sentence.");
    assert.equal(radar.rankedCount, 4);
  });

  it("counts a model's variants once and tracks movement since the last digest", () => {
    const previous: Pick<Radar, "leaderboard" | "coding"> = {
      leaderboard: [{ id: "lab/second", name: "Second", maker: "Lab", score: 60, rank: 1, change: null, isNew: false, url: "" }],
      coding: [],
    };
    const radar = modelRadar(all, now, previous);
    assert.deepEqual(radar.leaderboard.map((e) => [e.name, e.rank, e.change, e.isNew]), [
      ["Top Model", 1, null, true],
      ["Second", 2, -1, false],
      ["Fresh 1", 3, null, true],
      ["Old", 4, null, true],
    ]);
    assert.deepEqual(radar.coding.map((e) => e.name), ["Second", "Top Model"]);
  });

  it("splits maker and name, and drops listing suffixes", () => {
    assert.deepEqual(splitName("Anthropic: Claude Fable 5.2 (batch)"), { maker: "Anthropic", name: "Claude Fable 5.2" });
    assert.deepEqual(splitName("Plain"), { maker: "", name: "Plain" });
  });

  it("skips quantised copies of trending models", () => {
    const trending = trendingModels([{ id: "qwen/Qwen4" }, { id: "unsloth/Qwen4-GGUF" }, { id: "x/Qwen4-Uncensored" }, { id: "deepseek/V4" }]);
    assert.deepEqual(trending.map((t) => t.id), ["qwen/Qwen4", "deepseek/V4"]);
  });

  it("reads coin prices and rounds the daily change", () => {
    assert.deepEqual(coinPrices({ bitcoin: { usd: 44000, inr: 4_060_000, usd_24h_change: -2.98644 } }), [
      { coin: "Bitcoin", symbol: "BTC", usd: 44000, inr: 4_060_000, change24h: -2.99 },
    ]);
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

  it("asks for low thinking, and drops the setting if the model refuses it", async () => {
    const sent: { thinkingConfig?: unknown }[] = [];
    const responses = [
      reply({ error: { message: "Invalid value at 'generation_config.thinking_config'" } }, 400),
      reply({ candidates: [{ content: { parts: [{ text: '{"ok": true}' }] } }] }),
    ];
    const result = await geminiJson(
      {
        apiKey: "k",
        sleep: async () => {},
        fetchImpl: (async (_url: string, init: RequestInit) => {
          sent.push(JSON.parse(String(init.body)).generationConfig);
          return responses.shift()!;
        }) as typeof fetch,
      },
      "s",
      "p",
    );
    assert.deepEqual(result, { ok: true });
    assert.deepEqual(sent[0]!.thinkingConfig, { thinkingLevel: "LOW" });
    assert.equal(sent[1]!.thinkingConfig, undefined);
  });

  it("says when a reply was cut off at the length limit", async () => {
    const cut = reply({ candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: '{"field": [{"id": "f1"' }] } }] });
    await assert.rejects(geminiJson({ apiKey: "k", fetchImpl: (async () => cut) as typeof fetch }, "s", "p"), /cut off at the output limit/);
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

  const byModel = (answers: Record<string, () => Response>, asked: string[]) =>
    (async (url: string) => {
      const model = /models\/([^:]+):/.exec(url)![1]!;
      asked.push(model);
      return answers[model]!();
    }) as unknown as typeof fetch;
  const ok = () => reply({ candidates: [{ content: { parts: [{ text: '{"ok": true}' }] } }] });

  it("moves to the next model when the first is overloaded", async () => {
    const asked: string[] = [];
    const busy: string[] = [];
    const result = await geminiJsonWithFallback(
      { apiKey: "k", sleep: async () => {}, fetchImpl: byModel({ a: () => reply({ error: "high demand" }, 503), b: ok }, asked) },
      ["a", "b"],
      "s",
      "p",
      (from) => busy.push(from),
    );
    assert.deepEqual(result, { model: "b", reply: { ok: true } });
    assert.deepEqual(asked, ["a", "a", "b"]); // one retry on the busy model first
    assert.deepEqual(busy, ["a"]);
  });

  it("does not switch models over a bad reply, and throws when every model is busy", async () => {
    const asked: string[] = [];
    await assert.rejects(
      geminiJsonWithFallback({ apiKey: "k", sleep: async () => {}, fetchImpl: byModel({ a: () => reply({ error: "bad" }, 400), b: ok }, asked) }, ["a", "b"], "s", "p"),
      /HTTP 400/,
    );
    assert.deepEqual(asked, ["a"]);
    await assert.rejects(
      geminiJsonWithFallback({ apiKey: "k", sleep: async () => {}, fetchImpl: byModel({ a: () => reply({}, 429), b: () => reply({}, 503) }, []) }, ["a", "b"], "s", "p"),
      (error: unknown) => error instanceof GeminiError && error.status === 503,
    );
  });
});

describe("store rows", () => {
  it("numbers stories from 1 and sends the section and nulls for missing numbers", () => {
    const item = plainItem(scoreArticle(article({ title: "Kafka 5.0", excerpt: "x" })), "field");
    const radar: Radar = { newModels: [], leaderboard: [], coding: [], rankedCount: 0, trending: [], market: [] };
    const [row] = itemRows({ day: "2026-12-18", tldr: "t", aiModel: null, items: [item], radar, rejected: [] });
    assert.equal(row!.rank, 1);
    assert.equal(row!.section, "field");
    assert.equal(row!.points, null);
    assert.equal(row!.tag, "Engineering");
  });
});
