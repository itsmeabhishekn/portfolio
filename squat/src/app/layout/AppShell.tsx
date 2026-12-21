import { useEffect } from "react";
import { Outlet, useMatch } from "react-router-dom";
import { BottomNav } from "@/components/navigation/BottomNav";
import { SiteHeader } from "@/app/layout/SiteHeader";
import { SyncBanner } from "@/app/layout/SyncBanner";
import { prefetchRoutes } from "@/app/router/prefetch";
import { paths } from "@/config/paths";
import { useAsyncValue } from "@/hooks/useAsyncValue";
import { startSync } from "@/lib/sync";
import { useWeightUnit } from "@/lib/units";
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
  useEffect(() => startSync(), []);
  // Pages read the unit when they render; a change redraws them. The open
  // workout follows the unit itself, so it is never redrawn from scratch: that
  // would lose half-typed numbers and the timer's place.
  const unit = useWeightUnit();
  const inWorkout = useMatch(paths.workoutSession(":sessionId")) !== null;
  const activeSessionId = data?.activeSessionId ?? null;
  const upcomingWorkoutId = data?.upcomingWorkoutId ?? null;

  return (
    <div className={styles.shell}>
      <SiteHeader nav={{ activeSessionId, upcomingWorkoutId }} />
      <main className={styles.main}>
        <div className={styles.content}>
          <SyncBanner />
          <Outlet key={inWorkout ? "workout" : unit} />
        </div>
      </main>
      <BottomNav
        activeSessionId={activeSessionId}
        upcomingWorkoutId={upcomingWorkoutId}
      />
    </div>
  );
}
