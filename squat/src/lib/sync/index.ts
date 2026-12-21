import { useSyncExternalStore } from "react";
import { createLeaseLock } from "@/lib/sync/lease";
import type { PendingOp } from "@/lib/sync/ops";
import { createSyncQueue, type SyncState } from "@/lib/sync/queue";
import { api } from "@/services/api";
import { ApiError } from "@/services/api/client";

export { applyOp, overlay } from "@/lib/sync/ops";
export { cleanNote } from "@/lib/sync/ops";
export type { PendingOp, SetPatch } from "@/lib/sync/ops";
export type { SyncStall } from "@/lib/sync/queue";
export {
  loadSnapshot,
  pruneSnapshots,
  removeSnapshot,
  saveSnapshot,
} from "@/lib/sync/snapshot";

const STORAGE_KEY = "squat.sync-queue";

const lock = createLeaseLock({
  storage: localStorage,
  tabId: crypto.randomUUID(),
});

export const syncQueue = createSyncQueue({
  storage: localStorage,
  storageKey: STORAGE_KEY,
  lock,
  send: async (op) => {
    try {
      await sendOp(op);
    } catch (caught: unknown) {
      throw plainRefusal(op, caught);
    }
  },
});

/** What the lifter reads when the server refuses a write: no API wording. */
function plainRefusal(op: PendingOp, caught: unknown): unknown {
  if (
    !(caught instanceof ApiError) ||
    caught.status < 400 ||
    caught.status >= 500 ||
    caught.status === 401 ||
    caught.status === 408 ||
    caught.status === 429
  ) {
    return caught;
  }
  const what =
    op.kind === "set"
      ? "A set wasn't saved"
      : op.kind === "complete"
        ? "Finishing the workout wasn't saved"
        : op.kind === "removeSet"
          ? "A warm-up wasn't removed"
          : "A note wasn't saved";
  const why =
    caught.status === 404
      ? "that workout no longer exists"
      : caught.status === 409
        ? "the workout was already finished or changed"
        : caught.status === 403
          ? "this account can't make changes"
          : "the server didn't accept it";
  return new ApiError(`${what}: ${why}.`, caught.code, caught.status, caught.debug);
}

async function sendOp(op: PendingOp): Promise<void> {
  switch (op.kind) {
    case "set":
      await api.sessions.updateSet(op.sessionId, op.setId, op.patch);
      return;
    case "complete":
      await api.sessions.completeSession(op.sessionId, op.completedAt);
      return;
    case "liftNote":
      await api.sessions.updateSessionExercise(
        op.sessionId,
        op.sessionExerciseId,
        { note: op.note },
      );
      return;
    case "sessionNote":
      await api.sessions.updateSessionNote(op.sessionId, op.note);
      return;
    case "removeSet":
      try {
        await api.sessions.removeSet(op.sessionId, op.setId);
      } catch (caught: unknown) {
        // Already gone is what was asked for.
        if (!(caught instanceof ApiError && caught.status === 404)) {
          throw caught;
        }
      }
      return;
  }
}

const RETRY_MS = 10_000;

/** Keeps the queue draining: on launch, on reconnect, on return, and on a timer. */
export function startSync(): () => void {
  const flush = () => void syncQueue.flush();
  const onVisible = () => {
    if (document.visibilityState === "visible") {
      flush();
    }
  };
  const timer = window.setInterval(() => {
    if (syncQueue.getState().pending > 0) {
      flush();
    }
  }, RETRY_MS);

  // Another tab changed the queue: show its writes, and send them if it can't.
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(STORAGE_KEY)) {
      syncQueue.reload();
    }
  };

  window.addEventListener("online", flush);
  window.addEventListener("storage", onStorage);
  document.addEventListener("visibilitychange", onVisible);
  flush();

  return () => {
    window.clearInterval(timer);
    window.removeEventListener("online", flush);
    window.removeEventListener("storage", onStorage);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

export function useSyncState(): SyncState {
  return useSyncExternalStore(syncQueue.subscribe, syncQueue.getState);
}
