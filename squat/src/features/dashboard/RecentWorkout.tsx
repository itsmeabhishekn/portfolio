import { CardLink } from "@/components/ui";
import { paths } from "@/config/paths";
import { ResumeWorkoutButton } from "@/features/workouts/ResumeWorkoutButton";
import { formatDuration, formatKg, formatRelativeDate } from "@/lib/format";
import type { WorkoutHistoryItem } from "@/types/domain";
import styles from "./dashboard.module.css";

export function RecentWorkout({
  recent,
}: {
  recent: WorkoutHistoryItem | null;
}) {
  return (
    <section className={styles.section} aria-labelledby="recent-heading">
      <h2 className={styles.kicker} id="recent-heading">
        Last workout
      </h2>
      {recent ? (
        <>
          <CardLink to={paths.workoutSession(recent.session.id)}>
            <div className={styles.recentTop}>
              <p className="t-exercise">{recent.session.name}</p>
              <p className="t-secondary">
                {formatRelativeDate(
                  recent.session.completedAt ?? recent.session.startedAt,
                )}
              </p>
            </div>
            <p className="t-secondary">
              {recent.setCount} {recent.setCount === 1 ? "set" : "sets"}
              {recent.volumeKg > 0 ? ` · ${formatKg(recent.volumeKg)}` : ""}
              {recent.session.durationMinutes
                ? ` · ${formatDuration(recent.session.durationMinutes)}`
                : ""}
            </p>
          </CardLink>
          {recent.session.canResume ? (
            <ResumeWorkoutButton
              sessionId={recent.session.id}
              name={recent.session.name}
            />
          ) : null}
        </>
      ) : (
        <p className={styles.empty}>
          Your completed workouts will appear here.
        </p>
      )}
    </section>
  );
}
