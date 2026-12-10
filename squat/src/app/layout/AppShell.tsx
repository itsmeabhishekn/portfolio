import { Outlet, useLocation } from "react-router-dom";
import { DemoBanner } from "@/components/feedback/DemoBanner";
import { BottomNav } from "@/components/navigation/BottomNav";
import { SideNav } from "@/components/navigation/SideNav";
import { useAsyncValue } from "@/hooks/useAsyncValue";
import { api } from "@/services/api";
import styles from "./AppShell.module.css";

export function AppShell() {
  const location = useLocation();
  const { data } = useAsyncValue(
    () => api.sessions.getWorkoutTabTarget(),
    `workout-nav:${location.pathname}`,
  );
  const activeSessionId = data?.activeSessionId ?? null;
  const upcomingWorkoutId = data?.upcomingWorkoutId ?? null;

  return (
    <div className={styles.shell}>
      <SideNav
        activeSessionId={activeSessionId}
        upcomingWorkoutId={upcomingWorkoutId}
      />
      <main className={styles.main}>
        <div className={styles.content}>
          <DemoBanner />
          <Outlet />
        </div>
      </main>
      <BottomNav
        activeSessionId={activeSessionId}
        upcomingWorkoutId={upcomingWorkoutId}
      />
    </div>
  );
}
