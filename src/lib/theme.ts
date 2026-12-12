/**
 * Squat (a separate Vite app on the same domain) already stores a theme
 * preference under this key, so reading and writing the same one gives every
 * page a single light/dark setting. Keep in sync with squat/src/config/app.ts.
 */
export const THEME_STORAGE_KEY = "squat.theme-preference";

export function toggleTheme(): void {
  const root = document.documentElement;
  const next = root.dataset.theme === "dark" ? "light" : "dark";
  root.dataset.theme = next;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Storage blocked: the choice lasts until the page is reloaded.
  }
}
