/**
 * Read-only demo mode for the side apps (?demo=1). The apps swap Supabase for
 * bundled sample data and refuse every write, so a visitor can click through
 * without an account and nothing is ever stored.
 */
export const DEMO_PARAM = "demo";

export const DEMO_READ_ONLY_NOTICE =
  "This is the read-only demo, so changes aren't saved.";

const listeners = new Set<() => void>();

/** Client-only snapshot of the demo flag. */
export function isDemoUrl(): boolean {
  return new URLSearchParams(window.location.search).get(DEMO_PARAM) === "1";
}

/**
 * Store contract for useSyncExternalStore:
 *   const demo = useSyncExternalStore(subscribeDemo, isDemoUrl, () => false);
 * The server snapshot is false, so the static prerender never shows the demo.
 */
export function subscribeDemo(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("popstate", onChange);
  };
}

/** Adds or removes ?demo=1 without a reload, so the URL stays shareable. */
export function setDemoUrl(on: boolean): void {
  const url = new URL(window.location.href);
  if (on) url.searchParams.set(DEMO_PARAM, "1");
  else url.searchParams.delete(DEMO_PARAM);
  window.history.replaceState(null, "", url);
  for (const listener of listeners) listener();
}

/** Path with ?demo=1 appended, for links into an app's demo. */
export function demoHref(path: string): string {
  return `${path}?${DEMO_PARAM}=1`;
}

/** Deterministic PRNG so demo data looks the same on every visit. */
export function seededRandom(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
