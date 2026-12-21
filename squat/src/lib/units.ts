import { useSyncExternalStore } from "react";
import type { WeightUnit } from "@/types/domain";

/**
 * Weights are stored in kg everywhere (API, device queue, snapshots). The unit
 * only changes what the lifter sees and types, so conversion happens here, at
 * the edges.
 */

const KG_PER_LB = 0.45359237;
const STORAGE_KEY = "squat.weight-unit";

type Listener = () => void;
const listeners = new Set<Listener>();

function readStored(): WeightUnit {
  try {
    return localStorage.getItem(STORAGE_KEY) === "lb" ? "lb" : "kg";
  } catch {
    return "kg";
  }
}

// Remembered on the device so the first paint uses the right unit before
// /auth/me answers; the account setting wins once it arrives.
let current: WeightUnit = readStored();

export function getWeightUnit(): WeightUnit {
  return current;
}

// When the lifter last picked a unit on this device. An account check that
// started before that carries the old unit and must not undo the pick.
let pickedAt = 0;

/** The lifter's own choice (Profile). */
export function pickWeightUnit(unit: WeightUnit): void {
  pickedAt = Date.now();
  setWeightUnit(unit);
}

/** The unit stored on the account, as read by a check that started at `askedAt`. */
export function applyAccountWeightUnit(unit: WeightUnit, askedAt: number): void {
  if (askedAt < pickedAt) {
    return;
  }
  setWeightUnit(unit);
}

function setWeightUnit(unit: WeightUnit): void {
  if (unit === current) {
    return;
  }
  current = unit;
  try {
    localStorage.setItem(STORAGE_KEY, unit);
  } catch {
    // Not remembered on this device; the account still has it.
  }
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useWeightUnit(): WeightUnit {
  return useSyncExternalStore(subscribe, getWeightUnit);
}

/** kg to the unit shown: 2 decimals for kg, 1 for lb (135 lb stays 135). */
export function toDisplay(kg: number, unit: WeightUnit = current): number {
  return unit === "kg"
    ? Math.round(kg * 100) / 100
    : Math.round((kg / KG_PER_LB) * 10) / 10;
}

/** A typed weight back to kg, at the 2 decimals the API stores. */
export function fromDisplay(value: number, unit: WeightUnit = current): number {
  return unit === "kg"
    ? Math.round(value * 100) / 100
    : Math.round(value * KG_PER_LB * 100) / 100;
}

export function formatWeight(kg: number, unit: WeightUnit = current): string {
  const value = toDisplay(kg, unit).toLocaleString(undefined, {
    maximumFractionDigits: 1,
  });
  return `${value} ${unit}`;
}

/** A change, signed: "+2.5 kg", "-5 lb". */
export function formatWeightDelta(kg: number, unit: WeightUnit = current): string {
  const value = toDisplay(kg, unit);
  const rounded = Math.round(value * 10) / 10;
  return `${rounded > 0 ? "+" : ""}${rounded.toLocaleString(undefined, {
    maximumFractionDigits: 1,
  })} ${unit}`;
}

/**
 * A weight as it can be loaded in the unit. Plans are stored in kg, so 80 kg
 * reads 176.4 lb; in pounds that becomes 175 lb (5 lb jumps: a pair of 2.5 lb
 * plates). A weight already on a 2.5 lb mark (typed in pounds) is kept.
 */
export function loadableKg(kg: number, unit: WeightUnit = current): number {
  if (unit === "kg") {
    return kg;
  }
  const lb = kg / KG_PER_LB;
  if (Math.abs(lb - Math.round(lb / 2.5) * 2.5) < 0.06) {
    return kg;
  }
  return fromDisplay(Math.round(lb / 5) * 5, "lb");
}

/** Smallest sensible jump for the weight input. */
export function weightStep(unit: WeightUnit = current): number {
  return unit === "kg" ? 2.5 : 5;
}
