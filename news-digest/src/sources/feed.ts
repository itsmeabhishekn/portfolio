import { XMLParser } from "fast-xml-parser";
import { clip, plainText } from "../text.ts";
import type { Article, FeedKind } from "../types.ts";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
  // Keep strings as they are: "1.0" must not turn into the number 1.
  parseTagValue: false,
  processEntities: true,
  htmlEntities: true,
});

type Node = Record<string, unknown>;

const list = (value: unknown): unknown[] => (value == null ? [] : Array.isArray(value) ? value : [value]);

/** Text of a node that may be a string, a number or { "#text": ... }. */
function text(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (Array.isArray(value)) return text(value[0]);
  if (typeof value === "object") return text((value as Node)["#text"]);
  return "";
}

/** Atom links: the rel="alternate" one, else the first with an href. */
function atomLink(value: unknown): string {
  const links = list(value) as (Node | string)[];
  for (const link of links) {
    if (typeof link === "string") return link;
    const rel = link["@_rel"];
    if (!rel || rel === "alternate") return String(link["@_href"] ?? "");
  }
  const first = links[0];
  return typeof first === "object" && first ? String(first["@_href"] ?? "") : "";
}

function isoDate(value: string): string | null {
  if (!value) return null;
  const time = Date.parse(value.trim());
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

/** RSS 2.0, RSS 1.0 (RDF) or Atom, as articles. Bad entries are skipped. */
export function parseFeed(xml: string, source: string, kind: FeedKind = "field"): Article[] {
  const doc = parser.parse(xml) as Node;
  const rss = doc.rss as Node | undefined;
  const rdf = doc["rdf:RDF"] as Node | undefined;
  const feed = doc.feed as Node | undefined;

  const out: Article[] = [];
  if (rss || rdf) {
    const items = rss ? list((rss.channel as Node | undefined)?.item) : list(rdf?.item);
    for (const raw of items as Node[]) {
      const title = plainText(text(raw.title));
      const url = text(raw.link).trim() || text(raw.guid).trim();
      if (!title || !/^https?:\/\//.test(url)) continue;
      out.push({
        title,
        url,
        source,
        kind,
        publishedAt: isoDate(text(raw.pubDate) || text(raw["dc:date"])),
        excerpt: clip(plainText(text(raw.description) || text(raw["content:encoded"])), 700),
      });
    }
  } else if (feed) {
    for (const raw of list(feed.entry) as Node[]) {
      const title = plainText(text(raw.title));
      const url = atomLink(raw.link).trim();
      if (!title || !/^https?:\/\//.test(url)) continue;
      out.push({
        title,
        url,
        source,
        kind,
        publishedAt: isoDate(text(raw.published) || text(raw.updated)),
        excerpt: clip(plainText(text(raw.summary) || text(raw.content)), 700),
      });
    }
  } else {
    throw new Error("not an RSS or Atom feed");
  }
  return out;
}
