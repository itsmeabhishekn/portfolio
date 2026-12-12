import type { CrawlContext, RawJob } from "../types.ts";
import { isFresh } from "../parse/dates.ts";

/** This many too-old posts in a row means everything after them is older still. */
const STOP_AFTER_OLD = 8;

/**
 * Open job pages from newest to oldest and stop once the posts are too old.
 * Pass URLs already in that order (by id, or by place in the sitemap) and
 * already filtered by title and city, so nothing is opened that cannot fit.
 * When time runs out it returns what it has.
 */
export async function openNewestFirst<T>(
  items: T[],
  read: (item: T) => Promise<RawJob | null>,
  ctx: CrawlContext,
  label: string,
): Promise<RawJob[]> {
  const jobs: RawJob[] = [];
  let opened = 0;
  let oldInARow = 0;
  for (const item of items) {
    if (oldInARow >= STOP_AFTER_OLD) break;
    if (Date.now() > ctx.stopAt) {
      ctx.warn(`ran out of time after ${opened} pages; kept what was found`);
      break;
    }
    opened += 1;
    try {
      const job = await read(item);
      if (!job) continue;
      if (job.postedDate && job.postedDate < ctx.since) {
        oldInARow += 1;
        continue;
      }
      oldInARow = 0;
      if (isFresh(job, ctx.since, ctx.today)) jobs.push(job);
    } catch (error) {
      ctx.log(`${label}: ${(error as Error).message}`);
    }
  }
  ctx.log(`${label}: opened ${opened} of ${items.length} matching pages, ${jobs.length} since ${ctx.since}`);
  return jobs;
}
