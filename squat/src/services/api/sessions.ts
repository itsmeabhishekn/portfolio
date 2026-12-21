import { apiRequest } from "@/services/api/client";
import { parseSessionDetail, type SessionDetail } from "@/services/api/map";
import { getUpcomingWorkoutDetail } from "@/services/api/workouts";
import type { SetType, WorkoutSession } from "@/types/domain";

export type { SessionDetail };

export function getSessionDetail(sessionId: string): Promise<SessionDetail> {
  return apiRequest(`/workout-sessions/${sessionId}`, {
    parse: parseSessionDetail,
  });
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
  type?: SetType;
  /** When the set was logged on the device. */
  completedAt?: string;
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
    // Mid-workout, no other screen shows a single set; finishing refreshes them.
    invalidates: false,
  });
}

export interface UpdateSessionExerciseInput {
  skipped?: boolean;
  exerciseId?: string;
  note?: string | null;
}

/** The workout's own note; can be changed after the workout too. */
export function updateSessionNote(
  sessionId: string,
  note: string | null,
): Promise<SessionDetail> {
  return apiRequest(`/workout-sessions/${sessionId}`, {
    method: "PATCH",
    body: { note },
    parse: parseSessionDetail,
    invalidates: false,
  });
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
      // A note alone changes nothing another screen shows.
      invalidates: !(
        input.note !== undefined &&
        input.skipped === undefined &&
        input.exerciseId === undefined
      ),
    },
  );
}

export function completeSession(
  sessionId: string,
  completedAt?: string,
): Promise<SessionDetail> {
  return apiRequest(`/workout-sessions/${sessionId}/complete`, {
    method: "POST",
    body: completedAt === undefined ? undefined : { completedAt },
    parse: parseSessionDetail,
  });
}

/** The open session, whether a program day or freestyle. */
export function getOpenSession(): Promise<SessionDetail | null> {
  return apiRequest("/workout-sessions/in-progress", {
    parse: parseSessionDetail,
    notFoundValue: null,
  });
}

/** Resumes the open freestyle session, or starts an empty one. */
export async function startFreestyle(): Promise<WorkoutSession> {
  const detail = await apiRequest("/workout-sessions/freestyle", {
    method: "POST",
    parse: parseSessionDetail,
  });
  return detail.session;
}

export function addExercises(
  sessionId: string,
  exerciseIds: readonly string[],
): Promise<SessionDetail> {
  return apiRequest(`/workout-sessions/${sessionId}/exercises`, {
    method: "POST",
    body: { exerciseIds },
    parse: parseSessionDetail,
  });
}

export function removeExercise(
  sessionId: string,
  sessionExerciseId: string,
): Promise<SessionDetail> {
  return apiRequest(
    `/workout-sessions/${sessionId}/exercises/${sessionExerciseId}`,
    { method: "DELETE", parse: parseSessionDetail },
  );
}

/** A warm-up can go into any open workout; other sets into freestyle only. */
export function addSet(
  sessionId: string,
  sessionExerciseId: string,
  type?: SetType,
): Promise<SessionDetail> {
  return apiRequest(
    `/workout-sessions/${sessionId}/exercises/${sessionExerciseId}/sets`,
    {
      method: "POST",
      body: type === undefined ? undefined : { type },
      parse: parseSessionDetail,
    },
  );
}

export function removeSet(
  sessionId: string,
  setId: string,
): Promise<SessionDetail> {
  return apiRequest(`/workout-sessions/${sessionId}/sets/${setId}`, {
    method: "DELETE",
    parse: parseSessionDetail,
  });
}

/** Reopens a recently finished session, ending any other open one. */
export function resumeSession(sessionId: string): Promise<SessionDetail> {
  return apiRequest(`/workout-sessions/${sessionId}/resume`, {
    method: "POST",
    parse: parseSessionDetail,
  });
}

export function discardSession(sessionId: string): Promise<SessionDetail> {
  return apiRequest(`/workout-sessions/${sessionId}/discard`, {
    method: "POST",
    parse: parseSessionDetail,
  });
}

/**
 * Where the Workout tab goes: the open session if there is one (the API keeps
 * at most one per user), otherwise the upcoming program day.
 */
export async function getWorkoutTabTarget(): Promise<{
  activeSessionId: string | null;
  upcomingWorkoutId: string | null;
}> {
  const [open, upcoming] = await Promise.all([
    getOpenSession(),
    getUpcomingWorkoutDetail(),
  ]);
  return {
    activeSessionId: open?.session.id ?? null,
    upcomingWorkoutId: upcoming?.workout.id ?? null,
  };
}
