import { NavLink, useLocation } from "react-router-dom";
import { OTHER_APPS } from "@/config/app";
import { getPrimaryNav, isPrimaryNavActive } from "@/config/navigation";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/hooks/useTheme";
import { cx } from "@/lib/cx";
import styles from "./SiteHeader.module.css";

/**
 * Colour block shared by every app on the site: the way between apps and the
 * theme switch, then Squat's own pages on desktop (phones have the tab bar).
 * The portfolio's copy is src/components/AppHeader.tsx; keep the two alike.
 */
export function SiteHeader({
  nav,
}: {
  /** Left out on the sign-in page. */
  nav?: { activeSessionId: string | null; upcomingWorkoutId: string | null };
}) {
  const { pathname } = useLocation();
  const { user, signOut } = useAuth();
  const { resolved, setPreference } = useTheme();
  const demo = user?.readOnly ?? false;
  const items = nav ? getPrimaryNav(nav.activeSessionId, nav.upcomingWorkoutId) : [];
  const workoutTo = items.find((item) => item.key === "workout")?.to ?? "/dashboard";

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <div className={styles.bar}>
          {/* Outside Squat's /squat/ base: plain links, full page loads. */}
          <a href="/" className={styles.home}>
            Abhishek N
          </a>
          <nav className={styles.tabs} aria-label="Apps">
            {OTHER_APPS.map((app) => (
              <a key={app.href} href={demo ? `${app.href}?demo=1` : app.href} className={styles.tab}>
                {app.label}
              </a>
            ))}
            <span className={cx(styles.tab, styles.on)} aria-current="page">
              Squat
            </span>
          </nav>
          <button
            type="button"
            className={styles.theme}
            aria-label="Switch between light and dark"
            onClick={() => setPreference(resolved === "dark" ? "light" : "dark")}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {resolved === "dark" ? (
                <>
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                </>
              ) : (
                <path d="M20.99 12.49a9 9 0 1 1-9.48-9.48 7 7 0 0 0 9.48 9.48z" />
              )}
            </svg>
          </button>
        </div>

        {items.length > 0 ? (
          <nav className={styles.pages} aria-label="Primary">
            {items.map((item) => {
              const active = isPrimaryNavActive(item.key, pathname, workoutTo);
              return (
                <NavLink
                  key={item.key}
                  to={item.to}
                  className={cx(styles.page, active && styles.pageOn)}
                  aria-current={active ? "page" : undefined}
                >
                  {item.label}
                  {item.key === "workout" && nav?.activeSessionId ? <span className={styles.live}>Live</span> : null}
                </NavLink>
              );
            })}
          </nav>
        ) : null}

        {demo ? (
          <div className={styles.demo} role="note">
            <p>
              <strong>Demo account.</strong> Sample data, read-only: saving is turned off on the server.
            </p>
            <button type="button" onClick={signOut}>
              Exit demo
            </button>
          </div>
        ) : null}
      </div>
    </header>
  );
}
