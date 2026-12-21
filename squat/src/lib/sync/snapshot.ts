import type { KeyValueStorage } from "@/lib/sync/queue";
import type { SessionDetail } from "@/services/api/map";

const PREFIX = "squat.session.";

/**
 * The last state of an open workout, kept on the device so it can be reopened
 * with no signal. One snapshot at a time: the API allows one open session.
 */
export function saveSnapshot(
  detail: SessionDetail,
  storage: KeyValueStorage = localStorage,
): void {
  if (detail.session.status !== "in_progress") {
    return;
  }
  try {
    storage.setItem(PREFIX + detail.session.id, JSON.stringify(detail));
  } catch {
    // Full or blocked storage only costs the offline reopen.
  }
}

export function loadSnapshot(
  sessionId: string,
  storage: KeyValueStorage = localStorage,
): SessionDetail | null {
  try {
    const raw = storage.getItem(PREFIX + sessionId);
    if (raw === null) {
      return null;
    }
    const parsed = JSON.parse(raw) as SessionDetail;
    return parsed.session?.id === sessionId && Array.isArray(parsed.blocks)
      ? parsed
      : null;
  } catch {
    return null;
  }
}

export function removeSnapshot(
  sessionId: string,
  storage: Pick<Storage, "removeItem"> = localStorage,
): void {
  storage.removeItem(PREFIX + sessionId);
}

/** Drops snapshots of sessions other than the one still open. */
export function pruneSnapshots(
  keepSessionId: string | null,
  storage: Storage = localStorage,
): void {
  const stale: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key?.startsWith(PREFIX) && key !== PREFIX + (keepSessionId ?? "")) {
      stale.push(key);
    }
  }
  for (const key of stale) {
    storage.removeItem(key);
  }
}
