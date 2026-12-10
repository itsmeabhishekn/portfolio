import { apiRequest } from "@/services/api/client";
import { parseSessionDetail, type SessionDetail } from "@/services/api/map";
import { getUpcomingWorkoutDetail } from "@/services/api/workouts";
import type { WorkoutSession } from "@/types/domain";

export type { SessionDetail };

export function getSessionDetail(sessionId: string): Promise<SessionDetail> {
  return apiRequest(`/workout-sessions/${sessionId}`, {
    parse: parseSessionDetail,
  });
}

export async function getInProgressForWorkout(
  workoutId: string,
): Promise<WorkoutSession | null> {
  const detail = await apiRequest(
    `/workouts/${workoutId}/sessions/in-progress`,
    {
      parse: parseSessionDetail,
      notFoundValue: null,
    },
  );
  return detail?.session ?? null;
}

export async function startWorkout(workoutId: string): Promise<WorkoutSession> {
  const detail = await apiRequest(`/workouts/${workoutId}/sessions`, {
    method: "POST",
    parse: parseSessionDetail,
  });
  return detail.session;
}

export interface UpdateSetInput {
  weightKg?: number;
  reps?: number;
  rpe?: number | null;
  completed?: boolean;
}

export function updateSet(
  sessionId: string,
  setId: string,
  input: UpdateSetInput,
): Promise<SessionDetail> {
  return apiRequest(`/workout-sessions/${sessionId}/sets/${setId}`, {
    method: "PATCH",
    body: input,
    parse: parseSessionDetail,
  });
}

export interface UpdateSessionExerciseInput {
  skipped?: boolean;
  exerciseId?: string;
}

export function updateSessionExercise(
  sessionId: string,
  sessionExerciseId: string,
  input: UpdateSessionExerciseInput,
): Promise<SessionDetail> {
  return apiRequest(
    `/workout-sessions/${sessionId}/exercises/${sessionExerciseId}`,
    {
      method: "PATCH",
      body: input,
      parse: parseSessionDetail,
    },
  );
}

export function completeSession(sessionId: string): Promise<SessionDetail> {
  return apiRequest(`/workout-sessions/${sessionId}/complete`, {
    method: "POST",
    parse: parseSessionDetail,
  });
}

/**
 * Where the Workout tab goes. The API keeps at most one session open per user,
 * and while one is open it is always the upcoming workout.
 */
export async function getWorkoutTabTarget(): Promise<{
  activeSessionId: string | null;
  upcomingWorkoutId: string | null;
  upcomingName: string | null;
}> {
  const upcoming = await getUpcomingWorkoutDetail();
  if (!upcoming) {
    return { activeSessionId: null, upcomingWorkoutId: null, upcomingName: null };
  }
  if (!upcoming.inProgress) {
    return {
      activeSessionId: null,
      upcomingWorkoutId: upcoming.workout.id,
      upcomingName: upcoming.workout.name,
    };
  }
  const session = await getInProgressForWorkout(upcoming.workout.id);
  return {
    activeSessionId: session?.id ?? null,
    upcomingWorkoutId: upcoming.workout.id,
    upcomingName: upcoming.workout.name,
  };
}
