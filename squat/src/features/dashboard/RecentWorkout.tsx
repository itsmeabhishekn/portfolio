import { Link } from "react-router-dom";
import { paths } from "@/config/paths";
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
      <p className={styles.kicker} id="recent-heading">
        Recent
      </p>
      {recent ? (
        <div className={styles.recent}>
          <div className={styles.recentTop}>
            <h2 className="t-exercise">{recent.session.name}</h2>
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
          <Link
            className="t-secondary"
            to={paths.workoutSession(recent.session.id)}
          >
            View session
          </Link>
        </div>
      ) : (
        <p className={styles.empty}>
          Your completed workouts will appear here.
        </p>
      )}
    </section>
  );
}
