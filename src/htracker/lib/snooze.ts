/**
 * Habits whose "not done in a week" prompt was answered, and the day it may
 * come back. Remembered per browser.
 * Store contract for useSyncExternalStore; the server snapshot is NO_SNOOZES.
 */
export type Snoozes = Record<string, string>;

export const NO_SNOOZES: Snoozes = {};

const KEY = "htracker:snooze";
const listeners = new Set<() => void>();
let current: Snoozes | null = null;

export function readSnoozes(): Snoozes {
  if (current === null) {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
      current = value && typeof value === "object" ? (value as Snoozes) : NO_SNOOZES;
    } catch {
      current = NO_SNOOZES; // storage blocked or unreadable
    }
  }
  return current;
}

export function subscribeSnoozes(onChange: () => void): () => void {
  listeners.add(onChange);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY) return;
    current = null;
    onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function snooze(habitId: string, until: string) {
  current = { ...readSnoozes(), [habitId]: until };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Not remembered across visits.
  }
  for (const listener of listeners) listener();
}
