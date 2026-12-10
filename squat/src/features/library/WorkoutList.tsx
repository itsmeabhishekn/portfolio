import { EmptyState } from "@/components/ui";
import { WorkoutCard } from "@/features/library/WorkoutCard";
import type { WorkoutSummary } from "@/types/domain";
import styles from "@/pages/pages.module.css";

export function WorkoutList({
  workouts,
}: {
  workouts: readonly WorkoutSummary[];
}) {
  if (workouts.length === 0) {
    return (
      <EmptyState
        title="No workouts"
        body="Workout days show up here after a program is assigned to you."
      />
    );
  }

  return (
    <div className={styles.grid}>
      {workouts.map((workout) => (
        <WorkoutCard key={workout.id} workout={workout} showProgram />
      ))}
    </div>
  );
}
