import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, House } from "lucide-react";
import { ChallengeBar } from "@/components/ChallengeBar";
import { APPS_HUB_PATH, sideApps, type SideApp } from "@/data/apps";
import type { Challenge } from "@/lib/challenge";
import "./apps-bar.css";

/**
 * Thin navigation bar shown at the top of every side app (rendered from the
 * app's layout, so it is there in every state: signed out, error, loaded).
 * Colours come from `currentColor`, so it picks up each app's own theme.
 */
export function AppsBar({
  current,
  challenge,
  tools,
}: {
  current: SideApp["id"];
  /** Countdown card shown under the bar. */
  challenge?: Challenge;
  /** App controls shown in the bar before the Portfolio link (own row on phones). */
  tools?: ReactNode;
}) {
  const app = sideApps.find((a) => a.id === current);

  return (
    <div className="apps-bar">
      <nav className="apps-bar-inner" aria-label="Site">
        <Link href={APPS_HUB_PATH} className="apps-bar-link">
          <ArrowLeft aria-hidden="true" />
          <span>All apps</span>
        </Link>
        {app ? (
          <span className="apps-bar-current" aria-current="page">
            {app.name}
          </span>
        ) : null}
        {tools ? <div className="apps-bar-tools">{tools}</div> : null}
        <Link href="/" className="apps-bar-link apps-bar-home">
          <House aria-hidden="true" />
          <span>Portfolio</span>
        </Link>
      </nav>
      {challenge ? <ChallengeBar challenge={challenge} /> : null}
    </div>
  );
}
