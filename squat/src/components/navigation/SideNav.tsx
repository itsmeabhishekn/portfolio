import { NavLink, useLocation } from "react-router-dom";
import { APP_NAME } from "@/config/app";
import { getPrimaryNav, isPrimaryNavActive } from "@/config/navigation";
import { AppsHubLink } from "@/components/navigation/AppsHubLink";
import { navIcons } from "@/components/navigation/navIconMap";
import { cx } from "@/lib/cx";
import styles from "./SideNav.module.css";

/** Desktop navigation. Hidden below 1024px, where BottomNav takes over. */
export function SideNav({
  activeSessionId,
  upcomingWorkoutId,
}: {
  activeSessionId: string | null;
  upcomingWorkoutId: string | null;
}) {
  const { pathname } = useLocation();
  const items = getPrimaryNav(activeSessionId, upcomingWorkoutId);
  const workoutTo =
    items.find((item) => item.key === "workout")?.to ?? "/dashboard";

  return (
    <aside className={styles.rail}>
      <div className={styles.brand}>
        <span className={styles.mark} aria-hidden="true">
          <svg viewBox="0 0 32 32" fill="none">
            <path d="M4 16h24" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            <rect x="2" y="10" width="5" height="12" rx="1.4" fill="currentColor" />
            <rect x="25" y="10" width="5" height="12" rx="1.4" fill="currentColor" />
          </svg>
        </span>
        <span className={styles.name}>{APP_NAME}</span>
      </div>
      <nav className={styles.nav} aria-label="Primary">
        {items.map((item) => {
          const Icon = navIcons[item.key];
          const active = isPrimaryNavActive(item.key, pathname, workoutTo);
          return (
            <NavLink
              key={item.key}
              to={item.to}
              className={cx(styles.item, active && styles.active)}
              aria-current={active ? "page" : undefined}
            >
              <Icon />
              <span>{item.label}</span>
              {item.key === "workout" && activeSessionId ? (
                <span className={styles.live}>Live</span>
              ) : null}
            </NavLink>
          );
        })}
      </nav>
      <div className={styles.footer}>
        <AppsHubLink />
      </div>
    </aside>
  );
}
