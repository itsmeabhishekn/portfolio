import {
  fromDisplay,
  getWeightUnit,
  loadableKg,
  toDisplay,
  weightStep,
} from "@/lib/units";
import type {
  PerformedSet,
  PreviousPerformance,
  PreviousSet,
  Rpe,
  SetType,
  WeightUnit,
  WorkoutExercise,
} from "@/types/domain";

export interface SetDraft {
  weightKg: number | null;
  reps: number | null;
  rpe: Rpe | null;
  type: SetType;
}

export const RPE_OPTIONS: readonly Rpe[] = [
  6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10,
];

export const SET_TYPE_LABELS: Record<SetType, string> = {
  working: "Working",
  warmup: "Warm-up",
  drop: "Drop",
  failure: "Failure",
};

/** A warm-up for a lift with no warm-up history: light, a few reps. */
const WARMUP_REPS = 5;
const WARMUP_SHARE = 0.5;

/** Half the work, rounded to what loads in the lifter's unit (2.5 kg, 5 lb). */
function warmupWeight(targetKg: number, unit: WeightUnit): number {
  const step = weightStep(unit);
  const half = toDisplay(targetKg * WARMUP_SHARE, unit);
  return fromDisplay(Math.round(half / step) * step, unit);
}

/** What a set can hold; the inputs stop here too. */
export const MAX_WEIGHT_KG = 999;
export const MAX_REPS = 99;

export function canCompleteSet(draft: SetDraft): boolean {
  return (
    draft.weightKg !== null &&
    draft.weightKg >= 0 &&
    draft.weightKg <= MAX_WEIGHT_KG &&
    draft.reps !== null &&
    Number.isInteger(draft.reps) &&
    draft.reps >= 1 &&
    draft.reps <= MAX_REPS
  );
}

const isWarmup = (set: { type: SetType }) => set.type === "warmup";

/** Warm-ups and the work proper are matched only with their own kind. */
function sameKind(a: { type: SetType }, b: { type: SetType }): boolean {
  return isWarmup(a) === isWarmup(b);
}

/**
 * What the inputs start with for a set. Warm-ups and working sets are matched
 * only with their own kind, so a warm-up never sets the working weight.
 *
 * - A set logged before (and reopened to edit) keeps its own numbers.
 * - A fresh set repeats the last completed set of its kind in this lift, so a
 *   weight change on set 1 carries to set 2 and reps need no retyping.
 * - The first set of its kind starts from the same set last time (extra sets
 *   repeat the last one), so the aim is to match or beat it.
 * - With no history: working sets use the prescription; warm-ups half of it.
 */
export function draftForSet(
  set: PerformedSet,
  sets: readonly PerformedSet[],
  prescription: WorkoutExercise,
  lastTimeSets?: PreviousPerformance | null,
  unit: WeightUnit = getWeightUnit(),
): SetDraft {
  const type = set.type;
  if (set.reps !== null) {
    return { weightKg: set.weightKg, reps: set.reps, rpe: set.rpe, type };
  }

  const previous = sets
    .filter(
      (item) =>
        item.completed && item.setNumber < set.setNumber && sameKind(item, set),
    )
    .at(-1);
  // A default weight is one that loads in the lifter's unit: a kg plan shown
  // in pounds starts at 175 lb, not 176.4.
  const loadable = (kg: number | null) => (kg === null ? null : loadableKg(kg, unit));

  if (previous) {
    return {
      weightKg: loadable(previous.weightKg ?? set.weightKg),
      reps: previous.reps,
      rpe: null,
      type,
    };
  }

  const position = sets
    .filter((item) => sameKind(item, set))
    .findIndex((item) => item.id === set.id);
  const pastOfKind: readonly PreviousSet[] =
    lastTimeSets?.sets.filter((item) => sameKind(item, set)) ?? [];
  const lastTime = pastOfKind[Math.max(0, position)] ?? pastOfKind.at(-1);
  if (lastTime && lastTime.reps !== null) {
    return {
      weightKg: loadable(
        lastTime.weightKg ??
          set.weightKg ??
          (isWarmup(set) ? null : prescription.targetWeightKg),
      ),
      reps: lastTime.reps,
      rpe: null,
      type,
    };
  }

  if (isWarmup(set)) {
    const target = prescription.targetWeightKg;
    return {
      weightKg:
        loadable(set.weightKg) ??
        (target === null ? null : warmupWeight(target, unit)),
      reps: WARMUP_REPS,
      rpe: null,
      type,
    };
  }

  const target = prescription.targetReps;
  return {
    weightKg: loadable(set.weightKg ?? prescription.targetWeightKg),
    reps: typeof target === "number" ? target : target.min,
    rpe: null,
    type,
  };
}

/**
 * How each set is called on screen: warm-ups apart, so working sets count
 * 1, 2, 3 against the plan whatever warm-ups come first.
 */
export function setLabels(sets: readonly PerformedSet[]): Map<string, string> {
  const labels = new Map<string, string>();
  let warmups = 0;
  let work = 0;
  for (const set of sets) {
    if (isWarmup(set)) {
      warmups += 1;
      labels.set(set.id, `Warm-up ${warmups}`);
    } else {
      work += 1;
      labels.set(set.id, `Set ${work}`);
    }
  }
  return labels;
}
