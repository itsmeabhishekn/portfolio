import { useNavigate } from "react-router-dom";
import { Badge, Button } from "@/components/ui";
import { paths } from "@/config/paths";
import { UpcomingSwitcher } from "@/features/dashboard/UpcomingSwitcher";
import { formatMuscleGroupList } from "@/lib/workoutMeta";
import type { TodayWorkoutView } from "@/features/dashboard/loadDashboard";
import styles from "./dashboard.module.css";

export function TodayWorkout({
  today,
  onUpcomingChanged,
}: {
  today: TodayWorkoutView | null;
  onUpcomingChanged: () => void;
}) {
  const navigate = useNavigate();

  if (!today) {
    return (
      <section className={styles.section} aria-labelledby="today-heading">
        <h2 className={styles.kicker} id="today-heading">
          Today
        </h2>
        <div className={styles.hero}>
          <p className={styles.heroName}>No workout planned</p>
          <p className="t-secondary">
            You don&apos;t have a program yet, so there is nothing to train today.
          </p>
          <Button
            variant="secondary"
            onClick={() => navigate(paths.library)}
          >
            Open library
          </Button>
        </div>
      </section>
    );
  }

  const kicker =
    today.source === "in_progress"
      ? "In progress"
      : today.source === "override"
        ? "Switched for today"
        : "Today";

  return (
    <section className={styles.section} aria-labelledby="today-heading">
      <h2 className={styles.kicker} id="today-heading">
        Today
      </h2>
      <div className={styles.hero}>
        <div className={styles.heroMeta}>
          <div className={styles.heroTop}>
            <p className="t-meta">{today.program.name}</p>
            {today.source !== "rotation" ? (
              <Badge tone="accent">{kicker}</Badge>
            ) : null}
          </div>
          <p className={styles.heroName}>{today.workout.name}</p>
          <p className="t-secondary">
            {formatMuscleGroupList(today.muscleGroups)}
          </p>
          <div className={styles.heroStats}>
            <span>
              <strong>{today.exerciseCount}</strong>{" "}
              {today.exerciseCount === 1 ? "exercise" : "exercises"}
            </span>
            <span>
              <strong>~{today.estimatedMinutes}</strong> min
            </span>
          </div>
          {today.source === "override" && today.queuedName ? (
            <p className="t-secondary">
              {today.queuedName} stays queued until you complete or skip it.
            </p>
          ) : null}
        </div>
        <Button
          size="lg"
          onClick={() => navigate(paths.workoutTemplate(today.workout.id))}
        >
          {today.inProgress ? "Continue workout" : "Start workout"}
        </Button>
        <UpcomingSwitcher
          currentId={today.workout.id}
          discardsSession={today.inProgress}
          onChanged={() => onUpcomingChanged()}
        />
      </div>
    </section>
  );
}
