"use client";

import { Moon, Sun } from "lucide-react";
import { toggleTheme } from "@/lib/theme";

export function ThemeToggle() {
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label="Switch between light and dark"
      className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-elevated"
    >
      <Moon className="theme-moon size-5" aria-hidden="true" />
      <Sun className="theme-sun size-5" aria-hidden="true" />
    </button>
  );
}
