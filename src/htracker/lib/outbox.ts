import type { Checkin, CheckinStatus } from "@htracker/lib/types";

/**
 * Check-ins waiting to reach Supabase. They live in localStorage, per user, so
 * a tick made on a bad connection survives a reload and is sent later. Only the
 * latest choice for a habit and day is kept.
 * Store contract for useSyncExternalStore; the server snapshot is NO_MARKS.
 */
export type PendingMark = {
  habitId: string;
  day: string;
  /** Null clears the day. */
  status: CheckinStatus | null;
};

export const NO_MARKS: PendingMark[] = [];

const PREFIX = "htracker:outbox:";
const listeners = new Set<() => void>();
const cache = new Map<string, { raw: string | null; marks: PendingMark[] }>();
/** Used instead of storage once a write to it has failed. */
const memory = new Map<string, PendingMark[]>();

function isMark(value: unknown): value is PendingMark {
  const mark = value as PendingMark | null;
  return (
    typeof mark?.habitId === "string" &&
    typeof mark.day === "string" &&
    (mark.status === null || ["done", "slipped", "skipped"].includes(mark.status))
  );
}

function parse(raw: string | null): PendingMark[] {
  if (!raw) return NO_MARKS;
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter(isMark) : NO_MARKS;
  } catch {
    return NO_MARKS;
  }
}

/** Always reads storage, so another tab's changes are never overwritten. */
export function readOutbox(userId: string | null): PendingMark[] {
  if (!userId) return NO_MARKS;
  const held = memory.get(userId);
  if (held) return held;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(PREFIX + userId);
  } catch {
    return NO_MARKS; // storage blocked
  }
  const known = cache.get(userId);
  if (known && known.raw === raw) return known.marks;
  const marks = parse(raw);
  cache.set(userId, { raw, marks });
  return marks;
}

export function subscribeOutbox(onChange: () => void): () => void {
  listeners.add(onChange);
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key.startsWith(PREFIX)) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function write(userId: string, marks: PendingMark[]) {
  try {
    if (marks.length > 0) localStorage.setItem(PREFIX + userId, JSON.stringify(marks));
    else localStorage.removeItem(PREFIX + userId);
    memory.delete(userId);
  } catch {
    memory.set(userId, marks); // still retried until the tab closes
  }
  for (const listener of listeners) listener();
}

const sameDay = (a: PendingMark, b: PendingMark) =>
  a.habitId === b.habitId && a.day === b.day;

export function queueMark(userId: string, mark: PendingMark) {
  write(userId, [...readOutbox(userId).filter((row) => !sameDay(row, mark)), mark]);
}

/** Forgets a sent mark, unless the day was changed again while it was sending. */
export function settleMark(userId: string, mark: PendingMark) {
  write(
    userId,
    readOutbox(userId).filter((row) => !sameDay(row, mark) || row.status !== mark.status),
  );
}

/** The check-ins with one day set to `status` (null removes the row). */
export function withMark(
  checkins: Checkin[],
  userId: string,
  { habitId, day, status }: PendingMark,
): Checkin[] {
  const others = checkins.filter((row) => row.habit_id !== habitId || row.day !== day);
  return status === null
    ? others
    : [
        ...others,
        { habit_id: habitId, day, user_id: userId, status, created_at: `${day}T00:00:00.000Z` },
      ];
}

/** Change in the number of done days when `mark` is applied. */
export function doneDelta(checkins: Checkin[], mark: PendingMark): number {
  const was = checkins.some(
    (row) => row.habit_id === mark.habitId && row.day === mark.day && row.status === "done",
  );
  return Number(mark.status === "done") - Number(was);
}

/** Whether a failed save is worth repeating: the network, an expired session or a busy server. */
export function isRetryable(status: number): boolean {
  return status === 0 || status === 401 || status === 408 || status === 429 || status >= 500;
}
