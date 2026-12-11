import type { Challenge } from "@/lib/challenge";

/**
 * Side apps that live alongside the portfolio. The /apps/ hub, the footer link
 * and the "back to apps" bar all read from here, so adding, renaming or
 * reordering an app only happens in this file.
 *
 * `spa: true` marks an app that is built separately (Squat is a Vite app copied
 * into out/squat/). Those need a full page load rather than a Next.js <Link>.
 */
export type SideApp = {
  id: "squat" | "htracker" | "job-tracker";
  name: string;
  tagline: string;
  description: string;
  href: string;
  /** Opens the read-only demo with sample data. No account needed. */
  demoHref: string;
  spa?: boolean;
};

export const APPS_HUB_PATH = "/apps/";

/**
 * The job-hunt challenge shown at the top of the habit tracker and job tracker:
 * 30 days from the day the subscription was bought (6 Dec 2026 to 4 Jan 2027).
 */
export const JOB_HUNT_CHALLENGE: Challenge = {
  label: "30-day challenge",
  goal: "Land a job before the subscription runs out",
  start: "2026-12-06",
  days: 30,
};

export const sideApps: SideApp[] = [
  {
    id: "squat",
    name: "Squat",
    tagline: "Workout log",
    description:
      "Programs, live workout sessions and progress tracking, backed by the Squat API.",
    href: "/squat/",
    // Squat's demo is enforced by the API: POST /auth/demo issues a read-only token.
    demoHref: "/squat/login?demo=1",
    spa: true,
  },
  {
    id: "htracker",
    name: "Habit Logs",
    tagline: "Habit tracker",
    description:
      "Daily and weekly habits with streaks, XP and a consistency board.",
    href: "/htracker/",
    demoHref: "/htracker/?demo=1",
  },
  {
    id: "job-tracker",
    name: "Job tracker",
    tagline: "Application board",
    description:
      "Roles collected by the daily crawler, scored and tracked through each stage.",
    href: "/job-tracker/",
    demoHref: "/job-tracker/?demo=1",
  },
];
