import type {
  PerformedSet,
  PreviousPerformance,
  Rpe,
  WorkoutExercise,
} from "@/types/domain";

export interface SetDraft {
  weightKg: number | null;
  reps: number | null;
  rpe: Rpe | null;
}

export const RPE_OPTIONS: readonly Rpe[] = [
  6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10,
];

export function canCompleteSet(draft: SetDraft): boolean {
  return (
    draft.weightKg !== null &&
    draft.weightKg >= 0 &&
    draft.reps !== null &&
    Number.isInteger(draft.reps) &&
    draft.reps >= 1
  );
}

/**
 * What the inputs start with for a set.
 *
 * - A set logged before (and reopened to edit) keeps its own numbers.
 * - A fresh set repeats the last completed set of the same lift, so a weight
 *   change on set 1 carries to set 2 and reps need no retyping.
 * - The first set of a lift starts from what was lifted last time, set for
 *   set (extra sets repeat the last one), so the aim is to match or beat it.
 * - A lift never done before starts from the prescription.
 */
export function draftForSet(
  set: PerformedSet,
  sets: readonly PerformedSet[],
  prescription: WorkoutExercise,
  lastTimeSets?: PreviousPerformance | null,
): SetDraft {
  if (set.reps !== null) {
    return { weightKg: set.weightKg, reps: set.reps, rpe: set.rpe };
  }

  const previous = sets
    .filter((item) => item.completed && item.setNumber < set.setNumber)
    .at(-1);
  if (previous) {
    return {
      weightKg: previous.weightKg ?? set.weightKg,
      reps: previous.reps,
      rpe: null,
    };
  }

  const lastTime = lastTimeSets
    ? (lastTimeSets.sets[set.setNumber - 1] ?? lastTimeSets.sets.at(-1))
    : undefined;
  if (lastTime && lastTime.reps !== null) {
    return {
      weightKg:
        lastTime.weightKg ?? set.weightKg ?? prescription.targetWeightKg,
      reps: lastTime.reps,
      rpe: null,
    };
  }

  const target = prescription.targetReps;
  return {
    weightKg: set.weightKg ?? prescription.targetWeightKg,
    reps: typeof target === "number" ? target : target.min,
    rpe: null,
  };
}
