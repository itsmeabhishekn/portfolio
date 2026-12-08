import { useAuth } from "@/hooks/useAuth";
import styles from "./DemoBanner.module.css";

/** Shown on every page while the read-only demo account is signed in. */
export function DemoBanner() {
  const { user, signOut } = useAuth();
  if (!user?.readOnly) {
    return null;
  }

  return (
    <div className={styles.banner} role="note">
      <span className={styles.dot} aria-hidden="true" />
      <p className={styles.copy}>
        <strong>Demo account.</strong> Sample data, read-only: saving is turned
        off on the server.
      </p>
      <button type="button" className={styles.exit} onClick={signOut}>
        Exit demo
      </button>
    </div>
  );
}
