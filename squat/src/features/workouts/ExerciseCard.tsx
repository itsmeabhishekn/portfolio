import { Link } from "react-router-dom";
import { formatWeight, loadableKg } from "@/lib/units";
import { paths } from "@/config/paths";
import { formatRepTarget } from "@/lib/format";
import { formatMuscleGroup } from "@/lib/workoutMeta";
import type { Exercise, WorkoutExercise } from "@/types/domain";
import styles from "./template.module.css";

interface ExerciseCardProps {
  order: number;
  exercise: Exercise;
  prescription: WorkoutExercise;
}

export function ExerciseCard({
  order,
  exercise,
  prescription,
}: ExerciseCardProps) {
  return (
    <li>
      <Link className={styles.item} to={paths.exercise(exercise.id)}>
        <span className={styles.order} aria-hidden="true">
          {order}
        </span>
        <span className={styles.itemBody}>
          <span className="t-exercise">
            <span className="sr-only">Exercise {order}. </span>
            {exercise.name}
          </span>
          <span className={styles.sets}>
            {formatMuscleGroup(exercise.muscleGroup)}
          </span>
        </span>
        <span className={styles.prescription}>
          <strong>
            {prescription.targetSets} × {formatRepTarget(prescription.targetReps).replace(" reps", "")}
          </strong>
          <span>
            {prescription.targetWeightKg != null
              ? formatWeight(loadableKg(prescription.targetWeightKg))
              : "reps"}
          </span>
        </span>
      </Link>
    </li>
  );
}
