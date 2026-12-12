import { trainingDayStreak } from "@/lib/workoutMeta";
import { api } from "@/services/api";
import type { UpcomingSource } from "@/services/api/map";
import type {
  MuscleGroup,
  Program,
  Workout,
  WorkoutHistoryItem,
} from "@/types/domain";

export interface TodayWorkoutView {
  workout: Workout;
  program: Program;
  muscleGroups: readonly MuscleGroup[];
  exerciseCount: number;
  estimatedMinutes: number;
  inProgress: boolean;
  source: UpcomingSource | null;
  queuedName: string | null;
}

/** An open freestyle workout. It runs alongside the program, not in it. */
export interface FreestyleView {
  sessionId: string;
  name: string;
  liftCount: number;
  loggedSets: number;
}

export interface ProgressPrView {
  exerciseName: string;
  weightKg: number;
  reps: number;
  deltaKg: number | null;
}

export interface DashboardData {
  today: TodayWorkoutView | null;
  freestyle: FreestyleView | null;
  recent: WorkoutHistoryItem | null;
  pr: ProgressPrView | null;
  streak: number;
}

/** History and records are extras on Home: a failure there hides them only. */
function orNull<T>(promise: Promise<T>): Promise<T | null> {
  return promise.catch(() => null);
}

export async function loadDashboard(): Promise<DashboardData> {
  const [todayDetail, open, history, progress] = await Promise.all([
    api.workouts.getUpcomingWorkoutDetail(),
    api.sessions.getOpenSession(),
    orNull(api.progress.listHistory()),
    orNull(api.progress.getProgress()),
  ]);

  const latest = progress?.latestRecord ?? null;

  return {
    today: todayDetail
      ? {
          workout: todayDetail.workout,
          program: todayDetail.program,
          muscleGroups: todayDetail.muscleGroups,
          exerciseCount: todayDetail.exerciseCount,
          estimatedMinutes: todayDetail.estimatedMinutes,
          inProgress: todayDetail.inProgress,
          source: todayDetail.source,
          queuedName: todayDetail.queuedName,
        }
      : null,
    freestyle:
      open !== null && open.session.workoutId === null
        ? {
            sessionId: open.session.id,
            name: open.session.name,
            liftCount: open.blocks.length,
            loggedSets: open.blocks
              .flatMap((block) => block.sets)
              .filter((set) => set.completed).length,
          }
        : null,
    recent: history?.[0] ?? null,
    pr: latest
      ? {
          exerciseName: latest.exerciseName,
          weightKg: latest.weightKg,
          reps: latest.reps,
          deltaKg: latest.deltaKg,
        }
      : null,
    streak: trainingDayStreak(
      (history ?? []).map(
        (item) => item.session.completedAt ?? item.session.startedAt,
      ),
    ),
  };
}
