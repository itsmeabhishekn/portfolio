import { syncQueue, useSyncState } from "@/lib/sync";
import styles from "./AppShell.module.css";

/** Says when logged sets are still on this device, and when one was refused. */
export function SyncBanner() {
  const { pending, rejected, lastRejection } = useSyncState();

  if (pending === 0 && rejected === 0) {
    return null;
  }

  return (
    <div className={styles.sync} role="status" aria-live="polite">
      {pending > 0 ? (
        <p>
          {pending} {pending === 1 ? "change" : "changes"} saved on this device,
          waiting to sync.
          {typeof navigator !== "undefined" && !navigator.onLine
            ? " You're offline."
            : ""}
        </p>
      ) : null}
      {rejected > 0 ? (
        <p className={styles.syncWarn}>
          {rejected} {rejected === 1 ? "change" : "changes"} couldn't be saved
          {lastRejection ? `: ${lastRejection}` : "."}{" "}
          <button type="button" onClick={() => syncQueue.dismissRejected()}>
            Dismiss
          </button>
        </p>
      ) : null}
    </div>
  );
}
