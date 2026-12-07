import { HttpError, RobotsDisallowedError } from "./types.ts";

/** Readable reason for crawl_runs.errors. */
export function describeError(error: unknown): string {
  if (error instanceof RobotsDisallowedError) return `skipped: robots.txt disallows ${error.url}`;
  if (error instanceof HttpError && (error.status === 403 || error.status === 429)) {
    return `skipped: site refused the crawler (HTTP ${error.status})`;
  }
  return error instanceof Error ? error.message : String(error);
}
