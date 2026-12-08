import Link from "next/link";
import { ArrowLeft, House } from "lucide-react";
import { FocusQuote } from "@/components/FocusQuote";
import {
  APPS_HUB_PATH,
  sideApps,
  type FocusQuote as FocusQuoteData,
  type SideApp,
} from "@/data/apps";

/**
 * Thin navigation bar shown at the top of every side app (rendered from the
 * app's layout, so it is there in every state: signed out, error, loaded).
 * Colours come from `currentColor`, so it picks up each app's own theme.
 */
export function AppsBar({
  current,
  quote,
}: {
  current: SideApp["id"];
  quote?: FocusQuoteData;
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
        <Link href="/" className="apps-bar-link apps-bar-home">
          <House aria-hidden="true" />
          <span>Portfolio</span>
        </Link>
      </nav>
      {quote ? <FocusQuote quote={quote} /> : null}
    </div>
  );
}
