import { useSyncExternalStore } from "react";
import { createSyncQueue, type SyncState } from "@/lib/sync/queue";
import { api } from "@/services/api";

export { applyOp, overlay } from "@/lib/sync/ops";
export { cleanNote } from "@/lib/sync/ops";
export type { PendingOp, SetPatch } from "@/lib/sync/ops";
export {
  loadSnapshot,
  pruneSnapshots,
  removeSnapshot,
  saveSnapshot,
} from "@/lib/sync/snapshot";

export const syncQueue = createSyncQueue({
  storage: localStorage,
  send: async (op) => {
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
    }
  },
});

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

  window.addEventListener("online", flush);
  document.addEventListener("visibilitychange", onVisible);
  flush();

  return () => {
    window.clearInterval(timer);
    window.removeEventListener("online", flush);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

export function useSyncState(): SyncState {
  return useSyncExternalStore(syncQueue.subscribe, syncQueue.getState);
}
