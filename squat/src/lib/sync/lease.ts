import type { KeyValueStorage, SyncLock } from "@/lib/sync/queue";

interface Lease {
  tab: string;
  until: number;
}

/**
 * One tab sends at a time (the installed app and a browser tab share the
 * queue). The sending tab holds a short lease in storage and renews it while
 * it works. A tab that is closed or frozen in the background stops renewing,
 * so its lease runs out and another tab takes over: nothing waits on it.
 * Writes are safe to send twice, so an overlap at hand-over costs nothing.
 */
export function createLeaseLock({
  storage,
  tabId,
  key = "squat.sync-lease",
  ttlMs = 15_000,
  renewMs = 5_000,
  now = () => Date.now(),
}: {
  storage: KeyValueStorage;
  tabId: string;
  key?: string;
  ttlMs?: number;
  renewMs?: number;
  now?: () => number;
}): SyncLock {
  const read = (): Lease | null => {
    try {
      const value = JSON.parse(storage.getItem(key) ?? "null") as Partial<Lease> | null;
      return value && typeof value.tab === "string" && typeof value.until === "number"
        ? { tab: value.tab, until: value.until }
        : null;
    } catch {
      return null;
    }
  };
  const write = (): boolean => {
    try {
      storage.setItem(key, JSON.stringify({ tab: tabId, until: now() + ttlMs }));
      return true;
    } catch {
      return false;
    }
  };

  return async (work) => {
    const held = read();
    if (held !== null && held.tab !== tabId && held.until > now()) {
      return; // Another tab is sending; it reads the shared queue.
    }
    if (write() && read()?.tab !== tabId) {
      return; // Another tab claimed it at the same moment.
    }
    const renew = setInterval(write, renewMs);
    try {
      await work();
    } finally {
      clearInterval(renew);
      if (read()?.tab === tabId) {
        try {
          storage.removeItem?.(key);
        } catch {
          // Runs out on its own.
        }
      }
    }
  };
}
