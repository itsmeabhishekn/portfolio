import { describe, expect, it } from '@jest/globals';
import {
  buildProgress,
  estimateOneRepMax,
  summarizeSession,
  type LoggedSession,
} from './progress-math.js';

const done = new Date('2026-12-01T10:00:00.000Z');

function session(
  id: string,
  day: string,
  exercises: LoggedSession['exercises'],
): LoggedSession {
  return {
    id,
    workoutId: 'w-1',
    name: 'Push A',
    startedAt: new Date(`${day}T09:00:00.000Z`),
    completedAt: new Date(`${day}T10:05:00.000Z`),
    exercises,
  };
}

describe('estimateOneRepMax', () => {
  it('uses the lift itself for a single', () => {
    expect(estimateOneRepMax(100, 1)).toBe(100);
  });

  it('applies Epley above one rep', () => {
    expect(estimateOneRepMax(100, 5)).toBe(116.7);
  });
});

describe('summarizeSession', () => {
  it('counts only completed sets with weight and reps', () => {
    const summary = summarizeSession(
      session('s1', '2026-12-01', [
        {
          exerciseId: 'bench',
          exerciseName: 'Bench Press',
          sets: [
            { weightKg: 80, reps: 8, completedAt: done },
            { weightKg: 80, reps: 6, completedAt: done },
            { weightKg: 80, reps: null, completedAt: null },
          ],
        },
        {
          exerciseId: 'fly',
          exerciseName: 'Cable Fly',
          sets: [{ weightKg: 20, reps: 12, completedAt: null }],
        },
      ]),
    );

    expect(summary.setCount).toBe(2);
    expect(summary.volumeKg).toBe(1120);
    expect(summary.exerciseNames).toEqual(['Bench Press']);
    expect(summary.durationMinutes).toBe(65);
  });
});

describe('warm-up sets', () => {
  it('count toward neither history, volume nor records', () => {
    const logged = session('s1', '2026-12-01', [
      {
        exerciseId: 'bench',
        exerciseName: 'Bench Press',
        sets: [
          { weightKg: 140, reps: 5, completedAt: done, warmup: true },
          { weightKg: 80, reps: 8, completedAt: done },
        ],
      },
    ]);
    const summary = summarizeSession(logged);
    expect(summary.setCount).toBe(1);
    expect(summary.volumeKg).toBe(640);
    expect(buildProgress([logged]).records[0]?.weightKg).toBe(80);
  });
});

describe('buildProgress', () => {
  it('tracks the best set per lift and the latest improvement', () => {
    const result = buildProgress([
      // Given newest first, as the database returns them.
      session('s2', '2026-12-03', [
        {
          exerciseId: 'bench',
          exerciseName: 'Bench Press',
          sets: [{ weightKg: 85, reps: 5, completedAt: done }],
        },
      ]),
      session('s1', '2026-12-01', [
        {
          exerciseId: 'bench',
          exerciseName: 'Bench Press',
          sets: [
            { weightKg: 80, reps: 5, completedAt: done },
            { weightKg: 70, reps: 10, completedAt: done },
          ],
        },
      ]),
    ]);

    expect(result.records).toHaveLength(1);
    expect(result.records[0]).toMatchObject({
      exerciseId: 'bench',
      weightKg: 85,
      reps: 5,
      sessionId: 's2',
    });
    expect(result.series[0]?.points.map((point) => point.sessionId)).toEqual([
      's1',
      's2',
    ]);
    // 80 × 5 and 70 × 10 both estimate 93.3 kg; the heavier set wins the tie.
    expect(result.series[0]?.points[0]?.topWeightKg).toBe(80);
    expect(result.latestRecord).toMatchObject({
      sessionId: 's2',
      deltaKg: 5.9,
    });
  });

  it('shows the strongest first record until a lift improves', () => {
    const first = session('s1', '2026-12-01', [
      {
        exerciseId: 'squat',
        exerciseName: 'Back Squat',
        sets: [{ weightKg: 100, reps: 5, completedAt: done }],
      },
      {
        exerciseId: 'curl',
        exerciseName: 'Curl',
        sets: [{ weightKg: 15, reps: 10, completedAt: done }],
      },
    ]);
    expect(buildProgress([first]).latestRecord).toMatchObject({
      exerciseName: 'Back Squat',
      deltaKg: null,
    });

    const second = session('s2', '2026-12-03', [
      {
        exerciseId: 'squat',
        exerciseName: 'Back Squat',
        sets: [{ weightKg: 102.5, reps: 5, completedAt: done }],
      },
      {
        exerciseId: 'curl',
        exerciseName: 'Curl',
        sets: [{ weightKg: 20, reps: 10, completedAt: done }],
      },
    ]);
    // Curl gained 6.7 kg e1RM, squat 2.9 kg: the bigger gain is shown.
    expect(buildProgress([second, first]).latestRecord).toMatchObject({
      exerciseName: 'Curl',
      deltaKg: 6.7,
    });
  });

  it('keeps volume but makes no record for unloaded sets', () => {
    const result = buildProgress([
      session('s1', '2026-12-01', [
        {
          exerciseId: 'pullup',
          exerciseName: 'Pull-up',
          sets: [{ weightKg: 0, reps: 10, completedAt: done }],
        },
      ]),
    ]);

    expect(result.records).toEqual([]);
    expect(result.latestRecord).toBeNull();
    expect(result.series[0]?.points[0]?.volumeKg).toBe(0);
  });

  it('merges a lift that appears twice in one session', () => {
    const result = buildProgress([
      session('s1', '2026-12-01', [
        {
          exerciseId: 'row',
          exerciseName: 'Barbell Row',
          sets: [{ weightKg: 60, reps: 10, completedAt: done }],
        },
        {
          exerciseId: 'row',
          exerciseName: 'Barbell Row',
          sets: [{ weightKg: 70, reps: 8, completedAt: done }],
        },
      ]),
    ]);

    expect(result.series).toHaveLength(1);
    expect(result.series[0]?.points).toHaveLength(1);
    expect(result.series[0]?.points[0]?.volumeKg).toBe(1160);
  });
});
