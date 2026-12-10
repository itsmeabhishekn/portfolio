import { Link } from "react-router-dom";
import { paths } from "@/config/paths";
import type { ProgressPrView } from "@/features/dashboard/loadDashboard";
import styles from "./dashboard.module.css";

export function ProgressSnapshot({
  pr,
  streak,
}: {
  pr: ProgressPrView | null;
  streak: number;
}) {
  return (
    <section className={styles.section} aria-labelledby="progress-heading">
      <div className={styles.sectionHead}>
        <h2 className={styles.kicker} id="progress-heading">
          Progress
        </h2>
        <Link className="t-link t-secondary" to={paths.progress}>
          See all
        </Link>
      </div>
      <div className={styles.tiles}>
        <div className={styles.tile}>
          <p className="t-meta">Best lift</p>
          {pr ? (
            <>
              <p className={styles.tileValue}>
                {pr.weightKg} kg × {pr.reps}
              </p>
              <p className={`t-secondary ${styles.tileNote}`}>
                {pr.exerciseName}
                {pr.deltaKg != null && pr.deltaKg > 0 ? (
                  <span className={styles.delta}> ↑ {pr.deltaKg} kg</span>
                ) : null}
              </p>
            </>
          ) : (
            <p className={`t-secondary ${styles.tileNote}`}>
              Records show up as you lift.
            </p>
          )}
        </div>
        <div className={styles.tile}>
          <p className="t-meta">Streak</p>
          <p className={styles.tileValue}>
            {streak} {streak === 1 ? "day" : "days"}
          </p>
          <p className={`t-secondary ${styles.tileNote}`}>
            {streak > 0 ? "Days in a row with a workout" : "Train today to start one"}
          </p>
        </div>
      </div>
    </section>
  );
}
