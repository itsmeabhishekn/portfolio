export type WeightUnit = "kg" | "lb";

/** Warm-ups are logged but count toward nothing in progress and history. */
export type SetType = "working" | "warmup" | "drop" | "failure";

export type MuscleGroup =
  | "chest"
  | "back"
  | "shoulders"
  | "quads"
  | "hamstrings"
  | "glutes"
  | "adductors"
  | "calves"
  | "arms"
  | "core"
  | "full_body";

export type Equipment =
  | "barbell"
  | "dumbbell"
  | "machine"
  | "cable"
  | "bodyweight"
  | "other";

export type SessionStatus = "in_progress" | "completed" | "abandoned";

export type ThemePreference = "light" | "dark" | "system";

export type Rpe =
  | 1
  | 1.5
  | 2
  | 2.5
  | 3
  | 3.5
  | 4
  | 4.5
  | 5
  | 5.5
  | 6
  | 6.5
  | 7
  | 7.5
  | 8
  | 8.5
  | 9
  | 9.5
  | 10;

export type RepTarget = number | { min: number; max: number };

export interface User {
  id: string;
  displayName: string;
  email: string;
  /** The public demo account: the API refuses every write. */
  readOnly: boolean;
  weightUnit: WeightUnit;
}

export interface Exercise {
  id: string;
  name: string;
  muscleGroup: MuscleGroup;
  equipment: Equipment;
  region: string | null;
  focus: string | null;
  targetSubdivision: string | null;
}

export interface Program {
  id: string;
  userId: string;
  name: string;
  description: string;
  isActive: boolean;
  workoutIds: readonly string[];
}

export interface ProgramListItem {
  id: string;
  name: string;
  description: string;
  isActive: boolean;
  workoutCount: number;
}

export interface WorkoutSummary {
  id: string;
  name: string;
  notes: string | null;
  order: number;
  programId: string;
  programName: string;
  muscleGroups: readonly MuscleGroup[];
  exerciseCount: number;
  estimatedMinutes: number;
  inProgress: boolean;
}

export interface Workout {
  id: string;
  programId: string;
  name: string;
  notes: string | null;
}

export interface WorkoutExercise {
  id: string;
  workoutId: string;
  exerciseId: string;
  order: number;
  targetSets: number;
  targetReps: RepTarget;
  targetWeightKg: number | null;
  restSeconds: number;
}

export interface WorkoutSession {
  id: string;
  userId: string;
  /** Null for a freestyle session, which follows no program day. */
  workoutId: string | null;
  name: string;
  status: SessionStatus;
  startedAt: string;
  completedAt: string | null;
  durationMinutes: number | null;
  /** Finished recently enough for the API to reopen it. */
  canResume: boolean;
  notes: string | null;
}

export interface SessionExercise {
  id: string;
  sessionId: string;
  exerciseId: string;
  order: number;
}

/** One set from the last time a lift was done. */
export interface PreviousSet {
  weightKg: number | null;
  reps: number | null;
  rpe: Rpe | null;
  type: SetType;
}

/** What the lifter did the last time they did a lift. */
export interface PreviousPerformance {
  /** When that workout was finished. */
  date: string;
  sets: readonly PreviousSet[];
  /** The note left on the lift that time. */
  note: string | null;
}

export interface PerformedSet {
  id: string;
  sessionExerciseId: string;
  setNumber: number;
  weightKg: number | null;
  reps: number | null;
  rpe: Rpe | null;
  completed: boolean;
  completedAt: string | null;
  type: SetType;
}

export interface PersonalRecord {
  exerciseId: string;
  exerciseName: string;
  sessionId: string;
  weightKg: number;
  reps: number;
  estimated1RmKg: number;
  achievedAt: string;
}

export interface LatestPersonalRecord extends PersonalRecord {
  /** Gain in estimated 1RM over the previous best; null for a first record. */
  deltaKg: number | null;
}

export interface ProgressPoint {
  sessionId: string;
  date: string;
  estimated1RmKg: number;
  topWeightKg: number;
  volumeKg: number;
}

export interface ExerciseProgress {
  exerciseId: string;
  exerciseName: string;
  points: readonly ProgressPoint[];
}

export interface ProgressSummary {
  records: readonly PersonalRecord[];
  series: readonly ExerciseProgress[];
  latestRecord: LatestPersonalRecord | null;
}

export interface WorkoutHistoryItem {
  session: WorkoutSession;
  exerciseNames: readonly string[];
  volumeKg: number;
  setCount: number;
}
