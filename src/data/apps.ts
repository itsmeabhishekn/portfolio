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
  id: "squat" | "htracker" | "job-tracker" | "news";
  name: string;
  tagline: string;
  description: string;
  href: string;
  /** Opens the read-only demo with sample data. No account needed. */
  demoHref: string;
  spa?: boolean;
  /** Open to everyone: no demo and no sign-in, just a link to read it. */
  open?: boolean;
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
    id: "job-tracker",
    name: "Job tracker",
    tagline: "Application board",
    description:
      "Finds and scores backend roles every day, then tracks each one.",
    href: "/job-tracker/",
    demoHref: "/job-tracker/?demo=1",
  },
  {
    id: "htracker",
    name: "Habit Logs",
    tagline: "Habit tracker",
    description:
      "Daily habits with streaks and XP, quick to tick off on a phone.",
    href: "/htracker/",
    demoHref: "/htracker/?demo=1",
  },
  {
    id: "squat",
    name: "Squat",
    tagline: "Workout log",
    description:
      "A training log that always knows your next workout.",
    href: "/squat/",
    // Squat's demo is enforced by the API: POST /auth/demo issues a read-only token.
    demoHref: "/squat/login?demo=1",
    spa: true,
  },
  {
    id: "news",
    name: "Tech news",
    tagline: "Daily digest",
    description:
      "The day's backend, cloud and AI news, ranked and summarised every morning.",
    href: "/news/",
    demoHref: "/news/",
    open: true,
  },
];
