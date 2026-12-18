import Link from "next/link";
import type { ReactNode } from "react";
import { ChallengeBar } from "@/components/ChallengeBar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { sideApps, type SideApp } from "@/data/apps";
import { site } from "@/data/portfolio";
import type { Challenge } from "@/lib/challenge";
import "./app-header.css";

const TAB_LABEL: Record<SideApp["id"], string> = {
  "job-tracker": "Jobs",
  htracker: "Habits",
  squat: "Squat",
  news: "News",
};

/**
 * Colour block at the top of every side app: the way between apps, one line
 * saying where things stand, and progress towards it. Each app root sets
 * --app-field, --app-strong and --app-max. Squat (a separate build) has its own
 * copy in squat/src/app/layout/SiteHeader.tsx; keep the two alike.
 */
export function AppHeader({
  current,
  title,
  progress,
  tools,
  challenge,
  demo = false,
}: {
  current: SideApp["id"];
  title: string;
  progress?: ReactNode;
  tools?: ReactNode;
  challenge?: Challenge;
  /** In the demo, the other tabs open their demos too. */
  demo?: boolean;
}) {
  return (
    <header className="app-header on-color">
      <div className="app-header-inner">
        <div className="app-header-bar">
          <Link href="/" className="app-header-home">
            {site.name}
          </Link>
          <nav className="app-header-tabs" aria-label="Apps">
            {sideApps.map((app) => {
              const href = demo ? app.demoHref : app.href;
              const on = app.id === current;
              const props = {
                className: `app-header-tab ${on ? "is-on" : ""}`,
                "aria-current": on ? ("page" as const) : undefined,
              };
              // Squat is a separate Vite build, so it needs a full page load.
              return app.spa ? (
                <a key={app.id} href={href} {...props}>
                  {TAB_LABEL[app.id]}
                </a>
              ) : (
                <Link key={app.id} href={href} {...props}>
                  {TAB_LABEL[app.id]}
                </Link>
              );
            })}
          </nav>
        </div>
        {tools ? <div className="app-header-tools">{tools}</div> : null}
        <ThemeToggle />
        <div className="app-header-main">
          <h1>{title}</h1>
          {progress ? <div className="app-header-progress">{progress}</div> : null}
        </div>
        {challenge ? <ChallengeBar challenge={challenge} /> : null}
      </div>
    </header>
  );
}

/** Two labels over a bar. `steps` draws one segment per step instead. */
export function HeaderProgress({
  label,
  note,
  value,
  max,
  steps = false,
}: {
  label: string;
  note?: string;
  value: number;
  max: number;
  steps?: boolean;
}) {
  const shown = Math.min(value, max);
  return (
    <>
      <p className="app-progress-text">
        <span>{label}</span>
        {note ? <span>{note}</span> : null}
      </p>
      <div
        className="app-progress-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={shown}
      >
        {steps ? (
          Array.from({ length: max }, (_, i) => <span key={i} className={i < shown ? "is-on" : ""} />)
        ) : (
          <span>
            <span className="is-on" style={{ width: `${(shown / max) * 100}%` }} />
          </span>
        )}
      </div>
    </>
  );
}
