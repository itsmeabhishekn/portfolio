import { describe, expect, it } from "vitest";
import { canCompleteSet, draftForSet, setLabels } from "@/features/workouts/setDraft";
import { toDisplay } from "@/lib/units";
import { formatPreviousSets } from "@/lib/format";
import type {
  PerformedSet,
  PreviousPerformance,
  SetType,
  WorkoutExercise,
} from "@/types/domain";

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
    type: "working",
    ...patch,
  };
}

const past = (
  sets: { weightKg: number | null; reps: number | null; type?: SetType }[],
): PreviousPerformance => ({
  date: "2026-12-15T10:00:00.000Z",
  note: null,
  sets: sets.map((item) => ({ rpe: null, type: "working", ...item })),
});

const previous = past([
  { weightKg: 100, reps: 5 },
  { weightKg: 100, reps: 5 },
  { weightKg: 95, reps: 6 },
]);

describe("draftForSet with last time", () => {
  it("starts each set from the same set last time", () => {
    const sets = [set(1), set(2), set(3)];
    expect(draftForSet(sets[0]!, sets, prescription, previous)).toEqual({
      weightKg: 100,
      reps: 5,
      rpe: null,
      type: "working",
    });
    expect(draftForSet(sets[2]!, sets, prescription, previous)).toMatchObject({
      weightKg: 95,
      reps: 6,
    });
  });

  it("extra sets repeat the last set from last time", () => {
    const sets = [set(1), set(2), set(3), set(4)];
    expect(draftForSet(sets[3]!, sets, prescription, previous)).toMatchObject({
      weightKg: 95,
      reps: 6,
    });
  });

  it("a set already logged this session wins over last time", () => {
    const sets = [set(1, { completed: true, weightKg: 102.5, reps: 4 }), set(2)];
    expect(draftForSet(sets[1]!, sets, prescription, previous)).toMatchObject({
      weightKg: 102.5,
      reps: 4,
    });
  });

  it("a logged set keeps its own numbers and type", () => {
    const logged = set(1, { completed: true, weightKg: 90, reps: 7, rpe: 9, type: "drop" });
    expect(draftForSet(logged, [logged], prescription, previous)).toEqual({
      weightKg: 90,
      reps: 7,
      rpe: 9,
      type: "drop",
    });
  });

  it("falls back to the prescription for a lift never done", () => {
    const sets = [set(1)];
    expect(draftForSet(sets[0]!, sets, prescription, null)).toMatchObject({ weightKg: 60, reps: 8 });
    expect(draftForSet(sets[0]!, sets, prescription)).toMatchObject({ weightKg: 60, reps: 8 });
  });

  it("falls back when last time has no reps logged", () => {
    const sets = [set(1)];
    const blank = past([{ weightKg: 100, reps: null }]);
    expect(draftForSet(sets[0]!, sets, prescription, blank)).toMatchObject({ weightKg: 60, reps: 8 });
  });
});

describe("warm-ups", () => {
  const withWarmups = past([
    { weightKg: 40, reps: 8, type: "warmup" },
    { weightKg: 70, reps: 3, type: "warmup" },
    { weightKg: 100, reps: 5 },
    { weightKg: 100, reps: 5 },
  ]);

  it("match last time's warm-ups, and working sets match working sets", () => {
    const sets = [
      set(1, { type: "warmup" }),
      set(2, { type: "warmup" }),
      set(3),
      set(4),
    ];
    expect(draftForSet(sets[0]!, sets, prescription, withWarmups)).toMatchObject({ weightKg: 40, reps: 8, type: "warmup" });
    expect(draftForSet(sets[1]!, sets, prescription, withWarmups)).toMatchObject({ weightKg: 70, reps: 3 });
    expect(draftForSet(sets[2]!, sets, prescription, withWarmups)).toMatchObject({ weightKg: 100, reps: 5, type: "working" });
  });

  it("a logged warm-up never sets the first working weight", () => {
    const sets = [set(1, { type: "warmup", completed: true, weightKg: 40, reps: 8 }), set(2)];
    expect(draftForSet(sets[1]!, sets, prescription, previous)).toMatchObject({ weightKg: 100, reps: 5 });
  });

  it("with no warm-up history, start at half the planned weight", () => {
    const sets = [set(1, { type: "warmup" }), set(2)];
    expect(draftForSet(sets[0]!, sets, prescription, previous)).toMatchObject({ weightKg: 30, reps: 5 });
  });

  it("labels warm-ups apart so working sets count from 1", () => {
    const labels = setLabels([set(1, { type: "warmup" }), set(2), set(3, { type: "drop" })]);
    expect([...labels.values()]).toEqual(["Warm-up 1", "Set 1", "Set 2"]);
  });
});

describe("formatPreviousSets", () => {
  it("groups sets at the same weight", () => {
    expect(formatPreviousSets(previous.sets, "kg")).toBe("100 kg × 5, 5 · 95 kg × 6");
  });

  it("shows working sets in the chosen unit", () => {
    expect(formatPreviousSets([{ weightKg: 102.06, reps: 5 }], "lb")).toBe("225 lb × 5");
  });

  it("shows a dash for no weight and skips sets without reps", () => {
    expect(
      formatPreviousSets(
        [
          { weightKg: null, reps: 12 },
          { weightKg: 20, reps: null },
        ],
        "kg",
      ),
    ).toBe("— × 12");
  });
});

describe("limits and units", () => {
  it("refuses a set past what the server accepts", () => {
    const ok = { weightKg: 100, reps: 5, rpe: null, type: "working" as const };
    expect(canCompleteSet(ok)).toBe(true);
    expect(canCompleteSet({ ...ok, weightKg: 1000 })).toBe(false);
    expect(canCompleteSet({ ...ok, reps: 100 })).toBe(false);
  });

  it("starts a kg plan at a loadable pound weight", () => {
    const sets = [set(1)];
    const plan = { ...prescription, targetWeightKg: 80 };
    const draft = draftForSet(sets[0]!, sets, plan, null, "lb");
    expect(toDisplay(draft.weightKg!, "lb")).toBe(175);
  });
});
