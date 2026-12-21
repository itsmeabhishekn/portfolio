import { useSyncExternalStore } from "react";
import type { WeightUnit } from "@/types/domain";

/** Plates usually found in a gym, heaviest first, in each unit. */
export const PLATES: Record<WeightUnit, readonly number[]> = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25],
  lb: [45, 35, 25, 10, 5, 2.5],
};

export const BAR_OPTIONS: Record<WeightUnit, readonly number[]> = {
  kg: [20, 15, 10],
  lb: [45, 35, 25],
};

export interface PlateLoad {
  /** Plates for one side, heaviest first. */
  perSide: number[];
  /** Weight that standard plates cannot make (total, both sides). */
  leftOver: number;
}

/**
 * Plates per side for a total bar weight, both in the same unit. Null when the
 * total is less than the empty bar.
 */
export function platesPerSide(
  total: number,
  bar: number,
  plates: readonly number[],
): PlateLoad | null {
  if (total < bar - 1e-9) {
    return null;
  }
  let side = (total - bar) / 2;
  const perSide: number[] = [];
  for (const plate of plates) {
    while (side >= plate - 1e-9) {
      perSide.push(plate);
      side -= plate;
    }
  }
  const leftOver = Math.round(side * 2 * 100) / 100;
  return { perSide, leftOver: leftOver < 0.01 ? 0 : leftOver };
}

const BAR_KEY = "squat.bar-weight";
const listeners = new Set<() => void>();

function readBars(): Record<WeightUnit, number> {
  try {
    const parsed = JSON.parse(localStorage.getItem(BAR_KEY) ?? "{}") as Partial<
      Record<WeightUnit, unknown>
    >;
    const pick = (unit: WeightUnit) =>
      typeof parsed[unit] === "number" && BAR_OPTIONS[unit].includes(parsed[unit])
        ? parsed[unit]
        : BAR_OPTIONS[unit][0]!;
    return { kg: pick("kg"), lb: pick("lb") };
  } catch {
    return { kg: BAR_OPTIONS.kg[0]!, lb: BAR_OPTIONS.lb[0]! };
  }
}

let bars = readBars();

/** The empty bar the lifter uses, per unit. Kept on this device. */
export function getBarWeight(unit: WeightUnit): number {
  return bars[unit];
}

export function setBarWeight(unit: WeightUnit, weight: number): void {
  bars = { ...bars, [unit]: weight };
  try {
    localStorage.setItem(BAR_KEY, JSON.stringify(bars));
  } catch {
    // Kept for this visit only.
  }
  for (const listener of listeners) {
    listener();
  }
}

export function useBarWeight(unit: WeightUnit): number {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => bars[unit],
  );
}
