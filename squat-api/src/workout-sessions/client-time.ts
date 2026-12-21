/**
 * Sets and workouts are logged on the phone and may reach the server long after
 * the lifter tapped, so the phone's time is what gets stored. A phone clock can
 * be wrong, so a time is only believed if it is plausible.
 */

/** How far back a logged time may be (an offline workout that syncs later). */
export const MAX_CLIENT_AGE_MS = 3 * 24 * 60 * 60 * 1000;
/** Tolerated phone clock lead over the server. */
export const MAX_CLIENT_LEAD_MS = 2 * 60 * 1000;

export function resolveClientTime(
  claimed: string | undefined,
  now: Date,
  notBefore?: Date,
): Date {
  if (claimed === undefined) {
    return now;
  }
  const time = new Date(claimed);
  const ms = time.getTime();
  if (
    Number.isNaN(ms) ||
    ms > now.getTime() + MAX_CLIENT_LEAD_MS ||
    ms < now.getTime() - MAX_CLIENT_AGE_MS
  ) {
    return now;
  }
  if (notBefore !== undefined && ms < notBefore.getTime()) {
    return notBefore;
  }
  // A slightly fast phone clock must not put a time in the future.
  return ms > now.getTime() ? now : time;
}
