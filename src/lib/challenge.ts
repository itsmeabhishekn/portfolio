/**
 * A fixed-length countdown, counted in local calendar days ("YYYY-MM-DD").
 * Day 1 is the start date; the last day is start + days - 1.
 */
export type Challenge = {
  label: string;
  goal: string;
  start: string;
  days: number;
};

export type ChallengeStatus =
  | { phase: "upcoming"; startsIn: number; lastDay: string }
  | {
      phase: "active";
      /** Today's number, 1-based. */
      day: number;
      /** Days fully behind you. */
      done: number;
      /** Days still to go, today included. */
      left: number;
      lastDay: string;
    }
  | { phase: "over"; lastDay: string };

function toUtc(day: string): number {
  const [year, month, date] = day.split("-").map(Number);
  return Date.UTC(year, month - 1, date);
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
}

export function addDays(day: string, delta: number): string {
  return new Date(toUtc(day) + delta * 86_400_000).toISOString().slice(0, 10);
}

export function challengeStatus(challenge: Challenge, today: string): ChallengeStatus {
  const lastDay = addDays(challenge.start, challenge.days - 1);
  const offset = daysBetween(challenge.start, today);
  if (offset < 0) return { phase: "upcoming", startsIn: -offset, lastDay };
  if (offset >= challenge.days) return { phase: "over", lastDay };
  return {
    phase: "active",
    day: offset + 1,
    done: offset,
    left: challenge.days - offset,
    lastDay,
  };
}
