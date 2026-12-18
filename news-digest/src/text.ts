const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/** HTML or text from a feed, as one line of plain text. */
export function plainText(html: string): string {
  const withoutTags = html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/p>|<\/li>|<\/h\d>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  // Feeds often escape their HTML twice: decode, strip again.
  return decodeEntities(decodeEntities(withoutTags))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Cut at a word boundary and add an ellipsis. */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–—-]+$/, "")}…`;
}

/** The same story linked with or without tracking params, www or a trailing slash. */
export function normaliseUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    for (const key of [...u.searchParams.keys()]) {
      if (/^(utm_|ref$|ref_src$|source$|fbclid$|gclid$)/i.test(key)) u.searchParams.delete(key);
    }
    u.hostname = u.hostname.replace(/^www\./, "");
    u.protocol = "https:";
    return u.toString().replace(/\/$/, "");
  } catch {
    return url;
  }
}

const STOP = new Set(
  "a an and are as at be by for from has have how in is it its of on or that the this to was what when why will with you your new now".split(" "),
);

export function titleWords(title: string): Set<string> {
  return new Set(
    title
      .toLowerCase()
      .replace(/[^a-z0-9.+#]+/g, " ")
      .split(" ")
      .filter((w) => w.length > 1 && !STOP.has(w)),
  );
}

/** Share of words two titles have in common (Jaccard). */
export function titleSimilarity(a: string, b: string): number {
  const wa = titleWords(a);
  const wb = titleWords(b);
  if (!wa.size || !wb.size) return 0;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared += 1;
  return shared / (wa.size + wb.size - shared);
}

/** "26.15.1" in both titles: the same release, however each site words it. */
export function sameVersion(a: string, b: string): boolean {
  const versions = (t: string) => new Set(t.match(/\b\d+\.\d+\.\d+\b/g) ?? []);
  const va = versions(a);
  for (const v of versions(b)) if (va.has(v)) return true;
  return false;
}

/** Title words with plurals and tenses folded ("delays", "delayed" -> "delay"), for matching two outlets' headlines. */
export function stemmedWords(title: string): Set<string> {
  const out = new Set<string>();
  for (const w of titleWords(title)) {
    if (w.length < 3 && !/\d/.test(w)) continue;
    out.add(w.length > 4 ? w.replace(/(ing|ed|es|s)$/, "") : w);
  }
  return out;
}

/** Calendar day in India, YYYY-MM-DD. The digest is "today" for its reader. */
export function istDay(now = new Date()): string {
  return new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
}
