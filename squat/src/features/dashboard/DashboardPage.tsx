import { Skeleton } from "@/components/feedback/Spinner";
import { LoadError } from "@/components/feedback/LoadError";
import { firstName, greetingForHour } from "@/lib/format";
import { useAsyncValue } from "@/hooks/useAsyncValue";
import { useAuth } from "@/hooks/useAuth";
import { loadDashboard } from "@/features/dashboard/loadDashboard";
import { ProgressSnapshot } from "@/features/dashboard/ProgressSnapshot";
import { RecentWorkout } from "@/features/dashboard/RecentWorkout";
import { TodayWorkout } from "@/features/dashboard/TodayWorkout";
import { loadFailureCopy } from "@/services/api/client";
import styles from "./dashboard.module.css";

function DashboardSkeleton() {
  return (
    <div className={styles.skeletonStack} aria-busy="true" aria-live="polite">
      <Skeleton width="55%" height="2rem" />
      <Skeleton width="70%" height="1rem" />
      <Skeleton height="12rem" />
      <Skeleton width="30%" height="0.75rem" />
      <Skeleton height="3.5rem" />
    </div>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useAsyncValue(loadDashboard, "dashboard", {
    cache: true,
  });

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (error || !data) {
    const copy = loadFailureCopy(error);
    return (
      <LoadError
        title={copy.title}
        body={copy.body}
        onRetry={reload}
      />
    );
  }

  return (
    <div className={styles.page}>
      <header className={`band ${styles.intro}`}>
        <p className="t-meta">
          {new Intl.DateTimeFormat(undefined, {
            weekday: "long",
            month: "long",
            day: "numeric",
          }).format(new Date())}
        </p>
        <h1 className="t-display">
          {greetingForHour(new Date().getHours())}
          {user ? `, ${firstName(user.displayName)}` : ""}
        </h1>
      </header>

      <div className={styles.grid}>
        <div className={styles.primary}>
          <TodayWorkout
            today={data.today}
            freestyle={data.freestyle}
            onUpcomingChanged={reload}
          />
        </div>
        <div className={styles.side}>
          <ProgressSnapshot pr={data.pr} streak={data.streak} />
          <RecentWorkout recent={data.recent} />
        </div>
      </div>
    </div>
  );
}
