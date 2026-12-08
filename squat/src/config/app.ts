export const APP_NAME = "Squat";
export const APP_DESCRIPTION =
  "Resistance training, workout logging, and progress tracking.";

export const STORAGE_KEYS = {
  themePreference: "squat.theme-preference",
  sessionToken: "squat.session-token",
} as const;

export const TOUCH_TARGET_PX = 44;

/**
 * The portfolio's apps hub. It lives outside Squat's /squat/ base, so link to it
 * with a plain <a> (full page load), never a router <Link>.
 */
export const APPS_HUB_URL = "/apps/";
