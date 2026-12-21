import { describe, expect, it } from "vitest";
import { draftForSet } from "@/features/workouts/setDraft";
import { formatPreviousSets } from "@/lib/format";
import type { PerformedSet, WorkoutExercise } from "@/types/domain";

const prescription = {
  targetReps: { min: 8, max: 12 },
  targetWeightKg: 60,
} as unknown as WorkoutExercise;

function set(setNumber: number, patch: Partial<PerformedSet> = {}): PerformedSet {
  return {
    id: `s${setNumber}`,
    sessionExerciseId: "se",
    setNumber,
    weightKg: null,
    reps: null,
    rpe: null,
    completed: false,
    completedAt: null,
    ...patch,
  };
}

const previous = {
  date: "2026-12-15T10:00:00.000Z",
  sets: [
    { weightKg: 100, reps: 5, rpe: 8 as const },
    { weightKg: 100, reps: 5, rpe: null },
    { weightKg: 95, reps: 6, rpe: null },
  ],
};

describe("draftForSet with last time", () => {
  it("starts each set from the same set last time", () => {
    const sets = [set(1), set(2), set(3)];
    expect(draftForSet(sets[0]!, sets, prescription, previous)).toEqual({ weightKg: 100, reps: 5, rpe: null });
    expect(draftForSet(sets[2]!, [set(1, { completed: false }), set(2), set(3)], prescription, previous)).toEqual({ weightKg: 95, reps: 6, rpe: null });
  });

  it("extra sets repeat the last set from last time", () => {
    const sets = [set(1), set(2), set(3), set(4)];
    expect(draftForSet(sets[3]!, sets, prescription, previous)).toMatchObject({ weightKg: 95, reps: 6 });
  });

  it("a set already logged this session wins over last time", () => {
    const sets = [set(1, { completed: true, weightKg: 102.5, reps: 4 }), set(2)];
    expect(draftForSet(sets[1]!, sets, prescription, previous)).toEqual({ weightKg: 102.5, reps: 4, rpe: null });
  });

  it("a logged set keeps its own numbers", () => {
    const logged = set(1, { completed: true, weightKg: 90, reps: 7, rpe: 9 });
    expect(draftForSet(logged, [logged], prescription, previous)).toEqual({ weightKg: 90, reps: 7, rpe: 9 });
  });

  it("falls back to the prescription for a lift never done", () => {
    const sets = [set(1)];
    expect(draftForSet(sets[0]!, sets, prescription, null)).toEqual({ weightKg: 60, reps: 8, rpe: null });
    expect(draftForSet(sets[0]!, sets, prescription)).toEqual({ weightKg: 60, reps: 8, rpe: null });
  });

  it("falls back when last time has no reps logged", () => {
    const sets = [set(1)];
    const blank = { date: previous.date, sets: [{ weightKg: 100, reps: null, rpe: null }] };
    expect(draftForSet(sets[0]!, sets, prescription, blank)).toEqual({ weightKg: 60, reps: 8, rpe: null });
  });
});

describe("formatPreviousSets", () => {
  it("groups sets at the same weight", () => {
    expect(formatPreviousSets(previous.sets)).toBe("100 kg × 5, 5 · 95 kg × 6");
  });

  it("shows a dash for no weight and skips sets without reps", () => {
    expect(
      formatPreviousSets([
        { weightKg: null, reps: 12 },
        { weightKg: 20, reps: null },
      ]),
    ).toBe("— × 12");
  });
});
