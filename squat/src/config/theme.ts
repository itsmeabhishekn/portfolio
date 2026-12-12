import type { ThemePreference } from "@/types/domain";

export type ThemeMode = "light" | "dark";
export type { ThemePreference };

export const THEME_COLORS: Record<ThemeMode, string> = {
  light: "#ffa66b",
  dark: "#7a3512",
};

export function isThemePreference(value: string): value is ThemePreference {
  return value === "light" || value === "dark" || value === "system";
}
