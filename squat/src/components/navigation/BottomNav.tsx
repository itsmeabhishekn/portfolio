import { NavLink, useLocation } from "react-router-dom";
import { getPrimaryNav, isPrimaryNavActive } from "@/config/navigation";
import { navIcons } from "@/components/navigation/navIconMap";
import { cx } from "@/lib/cx";
import styles from "./BottomNav.module.css";

/** Phone and tablet tab bar. Hidden from 1024px, where SideNav takes over. */
export function BottomNav({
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
    <nav className={`glass ${styles.nav}`} aria-label="Primary">
      <div className={styles.items}>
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
              <span className={styles.icon}>
                <Icon />
                {item.key === "workout" && activeSessionId ? (
                  <span className={styles.dot} aria-label="Workout in progress" />
                ) : null}
              </span>
              <span className={styles.label}>{item.label}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
