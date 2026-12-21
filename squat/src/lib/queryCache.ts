/**
 * A tiny in-memory cache for screen data, so revisiting a tab paints at once
 * and refreshes quietly instead of starting from a skeleton.
 *
 * Every successful write to the API (POST/PATCH/DELETE) drops the whole cache:
 * one workout change can touch Home, Progress and the Workout tab at once.
 */

/** Inside this window a cached screen is shown as-is, with no refetch. */
export const FRESH_MS = 30_000;

interface Entry {
  data: unknown;
  at: number;
}

type Listener = () => void;

const entries = new Map<string, Entry>();
const listeners = new Set<Listener>();
let epoch = 0;

export function readCache<T>(key: string): { data: T; fresh: boolean } | null {
  const entry = entries.get(key);
  if (!entry) {
    return null;
  }
  return { data: entry.data as T, fresh: Date.now() - entry.at < FRESH_MS };
}

/** The epoch to pass back to writeCache; a clear in between voids the write. */
export function currentEpoch(): number {
  return epoch;
}

export function writeCache(key: string, data: unknown, startedAt: number): void {
  if (startedAt === epoch) {
    entries.set(key, { data, at: Date.now() });
  }
}

/** Forget everything without telling anyone (sign-out, rejected session). */
export function clearCache(): void {
  epoch += 1;
  entries.clear();
}

let notifyTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Forget everything and tell live subscribers to refetch. Subscribers are told
 * once per burst, so a queue of synced sets causes one refetch, not one each.
 */
export function invalidateCache(): void {
  clearCache();
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(() => {
    for (const listener of listeners) {
      listener();
    }
  }, 400);
}

export function onInvalidate(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
