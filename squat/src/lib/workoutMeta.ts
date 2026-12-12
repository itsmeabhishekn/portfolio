import type { Equipment, Exercise, MuscleGroup, WorkoutExercise } from "@/types/domain";

const MUSCLE_LABELS: Record<MuscleGroup, string> = {
  chest: "Chest",
  back: "Back",
  shoulders: "Shoulders",
  quads: "Quads",
  hamstrings: "Hamstrings",
  glutes: "Glutes",
  adductors: "Adductors",
  calves: "Calves",
  arms: "Arms",
  core: "Core",
  full_body: "Full body",
};

const WORK_SECONDS_PER_SET = 40;

export function formatMuscleGroup(group: MuscleGroup): string {
  return MUSCLE_LABELS[group];
}

const EQUIPMENT_LABELS: Record<Equipment, string> = {
  barbell: "Barbell",
  dumbbell: "Dumbbell",
  machine: "Machine",
  cable: "Cable",
  bodyweight: "Bodyweight",
  other: "Other",
};

/**
 * Whether a lift matches a search by name, muscle, equipment or region. Every
 * word must match, in any order: "bicep cable" finds "Cable Biceps Curl".
 */
export function matchesExercise(exercise: Exercise, query: string): boolean {
  const text = [
    exercise.name,
    formatMuscleGroup(exercise.muscleGroup),
    formatEquipment(exercise.equipment),
    exercise.region ?? "",
    exercise.focus ?? "",
  ]
    .join(" ")
    .toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

export function formatEquipment(equipment: Equipment): string {
  return EQUIPMENT_LABELS[equipment];
}

const REGION_ORDER = [
  "Chest",
  "Back",
  "Shoulders",
  "Arms",
  "Legs",
  "Core",
] as const;

export interface ExerciseFocusGroup {
  focus: string;
  exercises: readonly Exercise[];
}

export interface ExerciseRegionGroup {
  region: string;
  groups: readonly ExerciseFocusGroup[];
}

export function groupExercisesByRegion(
  exercises: readonly Exercise[],
): ExerciseRegionGroup[] {
  const regions = new Map<string, Map<string, Exercise[]>>();

  for (const exercise of exercises) {
    const region = exercise.region ?? formatMuscleGroup(exercise.muscleGroup);
    const focus = exercise.focus ?? formatMuscleGroup(exercise.muscleGroup);
    let focuses = regions.get(region);
    if (!focuses) {
      focuses = new Map();
      regions.set(region, focuses);
    }
    const bucket = focuses.get(focus);
    if (bucket) {
      bucket.push(exercise);
    } else {
      focuses.set(focus, [exercise]);
    }
  }

  const names = [...regions.keys()].sort((left, right) => {
    const leftRank = REGION_ORDER.indexOf(
      left as (typeof REGION_ORDER)[number],
    );
    const rightRank = REGION_ORDER.indexOf(
      right as (typeof REGION_ORDER)[number],
    );
    const leftOrder = leftRank === -1 ? REGION_ORDER.length : leftRank;
    const rightOrder = rightRank === -1 ? REGION_ORDER.length : rightRank;
    if (leftOrder !== rightOrder) {
      return leftOrder - rightOrder;
    }
    return left.localeCompare(right);
  });

  return names.map((region) => {
    const focuses = regions.get(region);
    return {
      region,
      groups: [...(focuses?.entries() ?? [])].map(([focus, items]) => ({
        focus,
        exercises: items,
      })),
    };
  });
}

export function uniqueMuscleGroups(
  groups: readonly MuscleGroup[],
): MuscleGroup[] {
  const seen = new Set<MuscleGroup>();
  const ordered: MuscleGroup[] = [];
  for (const group of groups) {
    if (!seen.has(group)) {
      seen.add(group);
      ordered.push(group);
    }
  }
  return ordered;
}

export function muscleGroupsFromExercises(
  items: readonly Exercise[],
): MuscleGroup[] {
  return uniqueMuscleGroups(items.map((item) => item.muscleGroup));
}

export function formatMuscleGroupList(groups: readonly MuscleGroup[]): string {
  return groups.map(formatMuscleGroup).join(" · ");
}

export function estimateWorkoutMinutes(
  items: readonly WorkoutExercise[],
): number {
  const seconds = items.reduce((sum, item) => {
    return sum + item.targetSets * (item.restSeconds + WORK_SECONDS_PER_SET);
  }, 0);
  return Math.max(1, Math.round(seconds / 60));
}

function localDayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Consecutive calendar days with a completed workout, in the user's own time
 * zone, ending today. A streak that reached yesterday still counts until today
 * is over; anything older is broken.
 */
export function trainingDayStreak(
  workoutDates: readonly string[],
  now = new Date(),
): number {
  const days = new Set(workoutDates.map((iso) => localDayKey(new Date(iso))));
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!days.has(localDayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
  }
  let streak = 0;
  while (days.has(localDayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
