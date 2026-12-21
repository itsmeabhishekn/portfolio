/**
 * Pure history and progress calculations over completed sessions. Kept free of
 * Prisma so the rules are easy to test.
 */

export interface LoggedSet {
  weightKg: number | null;
  reps: number | null;
  completedAt: Date | null;
  /** Warm-ups are kept in the log but count toward nothing. */
  warmup?: boolean;
}

export interface LoggedExercise {
  exerciseId: string;
  exerciseName: string;
  sets: readonly LoggedSet[];
}

export interface LoggedSession {
  id: string;
  /** Null for a freestyle session. */
  workoutId: string | null;
  name: string;
  startedAt: Date;
  completedAt: Date | null;
  exercises: readonly LoggedExercise[];
}

export interface HistoryItem {
  id: string;
  workoutId: string | null;
  name: string;
  startedAt: string;
  completedAt: string | null;
  durationMinutes: number | null;
  exerciseNames: string[];
  setCount: number;
  volumeKg: number;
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

export interface ExerciseSeries {
  exerciseId: string;
  exerciseName: string;
  points: ProgressPoint[];
}

export interface ProgressSummary {
  records: PersonalRecord[];
  series: ExerciseSeries[];
  latestRecord: LatestPersonalRecord | null;
}

interface DoneSet {
  weightKg: number;
  reps: number;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Epley estimate; a single rep is the lift itself. */
export function estimateOneRepMax(weightKg: number, reps: number): number {
  if (reps <= 1) {
    return round1(weightKg);
  }
  return round1(weightKg * (1 + reps / 30));
}

function doneSets(sets: readonly LoggedSet[]): DoneSet[] {
  const done: DoneSet[] = [];
  for (const set of sets) {
    if (
      set.completedAt !== null &&
      set.weightKg !== null &&
      set.reps !== null &&
      set.warmup !== true
    ) {
      done.push({ weightKg: set.weightKg, reps: set.reps });
    }
  }
  return done;
}

function volumeOf(sets: readonly DoneSet[]): number {
  return round1(sets.reduce((sum, set) => sum + set.weightKg * set.reps, 0));
}

function sessionDate(session: LoggedSession): Date {
  return session.completedAt ?? session.startedAt;
}

export function durationMinutes(
  startedAt: Date,
  completedAt: Date | null,
): number | null {
  if (completedAt === null) {
    return null;
  }
  const ms = completedAt.getTime() - startedAt.getTime();
  if (!Number.isFinite(ms) || ms < 0) {
    return null;
  }
  return Math.max(1, Math.round(ms / 60_000));
}

export function summarizeSession(session: LoggedSession): HistoryItem {
  const names: string[] = [];
  let setCount = 0;
  let volume = 0;
  for (const exercise of session.exercises) {
    const done = doneSets(exercise.sets);
    if (done.length === 0) {
      continue;
    }
    if (!names.includes(exercise.exerciseName)) {
      names.push(exercise.exerciseName);
    }
    setCount += done.length;
    volume += volumeOf(done);
  }
  return {
    id: session.id,
    workoutId: session.workoutId,
    name: session.name,
    startedAt: session.startedAt.toISOString(),
    completedAt: session.completedAt?.toISOString() ?? null,
    durationMinutes: durationMinutes(session.startedAt, session.completedAt),
    exerciseNames: names,
    setCount,
    volumeKg: round1(volume),
  };
}

/** The set with the best estimated 1RM; heavier wins a tie. */
function topSet(sets: readonly DoneSet[]): DoneSet & { e1rm: number } {
  let best: (DoneSet & { e1rm: number }) | null = null;
  for (const set of sets) {
    const e1rm = estimateOneRepMax(set.weightKg, set.reps);
    if (
      best === null ||
      e1rm > best.e1rm ||
      (e1rm === best.e1rm && set.weightKg > best.weightKg)
    ) {
      best = { ...set, e1rm };
    }
  }
  if (best === null) {
    throw new Error('topSet needs at least one set');
  }
  return best;
}

export function buildProgress(
  sessions: readonly LoggedSession[],
): ProgressSummary {
  const ordered = [...sessions].sort(
    (a, b) => sessionDate(a).getTime() - sessionDate(b).getTime(),
  );

  const best = new Map<string, PersonalRecord>();
  const series = new Map<string, ExerciseSeries>();
  // The latest real improvement over an earlier best; within one session the
  // biggest gain wins. First-ever records are not improvements.
  let latestGain: LatestPersonalRecord | null = null;

  for (const session of ordered) {
    const date = sessionDate(session).toISOString();

    // A lift can appear twice in one session when another was swapped for it.
    const byExercise = new Map<string, { name: string; sets: DoneSet[] }>();
    for (const exercise of session.exercises) {
      const done = doneSets(exercise.sets);
      if (done.length === 0) {
        continue;
      }
      const entry = byExercise.get(exercise.exerciseId) ?? {
        name: exercise.exerciseName,
        sets: [],
      };
      entry.sets.push(...done);
      byExercise.set(exercise.exerciseId, entry);
    }

    for (const [exerciseId, entry] of byExercise) {
      const top = topSet(entry.sets);
      const line = series.get(exerciseId) ?? {
        exerciseId,
        exerciseName: entry.name,
        points: [],
      };
      line.points.push({
        sessionId: session.id,
        date,
        estimated1RmKg: top.e1rm,
        topWeightKg: top.weightKg,
        volumeKg: volumeOf(entry.sets),
      });
      series.set(exerciseId, line);

      // Unloaded sets (bodyweight logged as 0 kg) make no meaningful record.
      if (top.weightKg <= 0) {
        continue;
      }
      const previous = best.get(exerciseId);
      if (previous === undefined || top.e1rm > previous.estimated1RmKg) {
        const record: PersonalRecord = {
          exerciseId,
          exerciseName: entry.name,
          sessionId: session.id,
          weightKg: top.weightKg,
          reps: top.reps,
          estimated1RmKg: top.e1rm,
          achievedAt: date,
        };
        best.set(exerciseId, record);
        if (previous !== undefined) {
          const deltaKg = round1(top.e1rm - previous.estimated1RmKg);
          if (
            latestGain === null ||
            latestGain.sessionId !== session.id ||
            deltaKg > (latestGain.deltaKg ?? 0)
          ) {
            latestGain = { ...record, deltaKg };
          }
        }
      }
    }
  }

  const byName = (a: { exerciseName: string }, b: { exerciseName: string }) =>
    a.exerciseName.localeCompare(b.exerciseName);

  // With no improvement yet, show the strongest lift as the record to beat.
  const strongest = [...best.values()].reduce<PersonalRecord | null>(
    (top, record) =>
      top === null || record.estimated1RmKg > top.estimated1RmKg ? record : top,
    null,
  );

  return {
    records: [...best.values()].sort(byName),
    series: [...series.values()].sort(byName),
    latestRecord:
      latestGain ?? (strongest === null ? null : { ...strongest, deltaKg: null }),
  };
}
