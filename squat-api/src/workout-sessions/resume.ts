/**
 * How long a finished workout can be reopened. Finishing it again dates it to
 * that moment, so reopening an old one would move it in history.
 */
export const RESUME_WINDOW_MS = 12 * 60 * 60 * 1000;

export function canResume(completedAt: Date | null, now = new Date()): boolean {
  return (
    completedAt !== null &&
    now.getTime() - completedAt.getTime() <= RESUME_WINDOW_MS
  );
}
