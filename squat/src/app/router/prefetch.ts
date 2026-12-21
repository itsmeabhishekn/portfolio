/**
 * Downloads the tab pages in the background once the app is idle, so the first
 * click on each tab does not wait for its chunk. The specifiers match the ones
 * in the router, so the bundler shares one chunk per page.
 */
const loaders = [
  () => import("@/features/dashboard/DashboardPage"),
  () => import("@/pages/LibraryPage"),
  () => import("@/pages/ProgressPage"),
  () => import("@/pages/ProfilePage"),
  () => import("@/features/workouts/WorkoutTemplatePage"),
  () => import("@/pages/WorkoutPages"),
  () => import("@/pages/ExercisePages"),
  () => import("@/pages/ProgramPages"),
];

/** Returns a cleanup that cancels anything not yet started. */
export function prefetchRoutes(): () => void {
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection;
  if (connection?.saveData) {
    return () => undefined;
  }

  let cancelled = false;
  const run = () => {
    for (const load of loaders) {
      if (cancelled) {
        return;
      }
      void load().catch(() => undefined);
    }
  };

  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: 4_000 });
    return () => {
      cancelled = true;
      window.cancelIdleCallback(id);
    };
  }
  const id = window.setTimeout(run, 1_500);
  return () => {
    cancelled = true;
    window.clearTimeout(id);
  };
}
