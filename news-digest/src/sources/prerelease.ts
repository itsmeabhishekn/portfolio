/** Canary, nightly, beta and release-candidate builds are noise for a daily read. */
export function isPrerelease(title: string): boolean {
  return /\b(canary|nightly|alpha|beta|rc|preview|dev|insiders)\b|-rc\.?\d|-(alpha|beta)\b/i.test(title);
}
