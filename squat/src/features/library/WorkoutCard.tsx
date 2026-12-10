import { Badge, CardLink } from "@/components/ui";
import { paths } from "@/config/paths";
import { formatMuscleGroupList } from "@/lib/workoutMeta";
import type { WorkoutSummary } from "@/types/domain";
import styles from "@/pages/pages.module.css";

/** One program day, linking to its template. */
export function WorkoutCard({
  workout,
  showProgram = false,
}: {
  workout: WorkoutSummary;
  showProgram?: boolean;
}) {
  return (
    <CardLink to={paths.workoutTemplate(workout.id)}>
      <div className={styles.cardTitleRow}>
        <h2 className="t-exercise">{workout.name}</h2>
        {workout.inProgress ? <Badge tone="accent">In progress</Badge> : null}
      </div>
      <p className="t-secondary">
        {workout.notes ?? formatMuscleGroupList(workout.muscleGroups)}
      </p>
      <div className={styles.cardMeta}>
        {showProgram ? <span>{workout.programName}</span> : null}
        <span>
          {workout.exerciseCount}{" "}
          {workout.exerciseCount === 1 ? "exercise" : "exercises"}
        </span>
        <span>~{workout.estimatedMinutes} min</span>
      </div>
    </CardLink>
  );
}
