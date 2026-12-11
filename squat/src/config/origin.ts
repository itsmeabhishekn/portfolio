export const CANONICAL_ORIGIN = "https://abhishekn.dev";

export function canonicalHref(href: string): string | null {
  const url = new URL(href);
  const onWww = url.hostname === "www.abhishekn.dev";
  const onApexHttp =
    url.hostname === "abhishekn.dev" && url.protocol === "http:";
  if (!onWww && !onApexHttp) {
    return null;
  }
  url.protocol = "https:";
  url.hostname = "abhishekn.dev";
  url.port = "";
  return url.toString();
}

export function redirectToCanonicalHost(): boolean {
  const next = canonicalHref(window.location.href);
  if (next === null) {
    return false;
  }
  window.location.replace(next);
  return true;
}
