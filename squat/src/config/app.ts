export const APP_NAME = "Squat";
export const APP_DESCRIPTION =
  "Resistance training, workout logging, and progress tracking.";

export const STORAGE_KEYS = {
  themePreference: "squat.theme-preference",
  demoToken: "squat.demo-token",
  /** Squat's own token from before the shared Supabase login. Removed on load. */
  legacySessionToken: "squat.session-token",
} as const;

export const TOUCH_TARGET_PX = 44;

/**
 * The portfolio's other apps. They live outside Squat's /squat/ base, so link
 * with a plain <a> (full page load), never a router <Link>.
 */
export const OTHER_APPS = [
  { label: "Jobs", href: "/job-tracker/" },
  { label: "Habits", href: "/htracker/" },
  { label: "News", href: "/news/" },
] as const;
