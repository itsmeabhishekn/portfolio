import { useEffect } from "react";
import { Outlet } from "react-router-dom";
import { BottomNav } from "@/components/navigation/BottomNav";
import { SiteHeader } from "@/app/layout/SiteHeader";
import { prefetchRoutes } from "@/app/router/prefetch";
import { useAsyncValue } from "@/hooks/useAsyncValue";
import { api } from "@/services/api";
import styles from "./AppShell.module.css";

export function AppShell() {
  // Fetched once, then only after a write to the API (a workout started,
  // finished or switched), not on every tab click.
  const { data } = useAsyncValue(
    () => api.sessions.getWorkoutTabTarget(),
    "workout-nav",
    { cache: true, refetchOnInvalidate: true },
  );

  useEffect(() => prefetchRoutes(), []);
  const activeSessionId = data?.activeSessionId ?? null;
  const upcomingWorkoutId = data?.upcomingWorkoutId ?? null;

  return (
    <div className={styles.shell}>
      <SiteHeader nav={{ activeSessionId, upcomingWorkoutId }} />
      <main className={styles.main}>
        <div className={styles.content}>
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
