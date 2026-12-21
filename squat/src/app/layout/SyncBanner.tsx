import { useEffect } from "react";
import { syncQueue, useSyncState, type SyncStall } from "@/lib/sync";
import styles from "./AppShell.module.css";

/** A refusal is shown this long, then cleared (it can also be dismissed). */
const REJECTION_MS = 10_000;

const STALL_COPY: Record<SyncStall, string> = {
  offline: "You're offline. They'll sync when you're back.",
  signin: "Waiting for your sign-in to refresh.",
  server: "The server isn't answering yet. Retrying.",
};

/**
 * Speaks up only when sync is stuck or a write was refused. A set that syncs
 * straight away shows nothing.
 */
export function SyncBanner() {
  const { pending, rejected, lastRejection, stalled, flushing } = useSyncState();

  useEffect(() => {
    if (rejected === 0) {
      return;
    }
    const timer = window.setTimeout(
      () => syncQueue.dismissRejected(),
      REJECTION_MS,
    );
    return () => window.clearTimeout(timer);
  }, [rejected, lastRejection]);

  const waiting = pending > 0 && stalled !== null;
  if (!waiting && rejected === 0) {
    return null;
  }

  return (
    <div className={styles.sync} role="status" aria-live="polite">
      {waiting ? (
        <p>
          {pending} {pending === 1 ? "change" : "changes"} saved on this device.{" "}
          {STALL_COPY[stalled]}
          {stalled !== "offline" ? (
            <button
              type="button"
              className={styles.syncAction}
              disabled={flushing}
              onClick={() => void syncQueue.flush()}
            >
              {flushing ? "Retrying…" : "Retry now"}
            </button>
          ) : null}
        </p>
      ) : null}
      {rejected > 0 ? (
        <p className={styles.syncWarn}>
          {rejected} {rejected === 1 ? "change" : "changes"} couldn't be saved
          {lastRejection ? `: ${lastRejection}` : "."}{" "}
          <button
            type="button"
            className={styles.syncAction}
            onClick={() => syncQueue.dismissRejected()}
          >
            Dismiss
          </button>
        </p>
      ) : null}
    </div>
  );
}
