"use client";

import { Eye, X } from "lucide-react";
import "./demo-banner.css";

/**
 * Top-of-app strip shown in read-only demo mode. `notice` flashes the reason a
 * write was refused, so the visitor sees it where they are looking.
 */
export function DemoBanner({
  notice,
  onDismissNotice,
  onExit,
}: {
  notice?: string;
  onDismissNotice?: () => void;
  onExit: () => void;
}) {
  return (
    <div className="demo-banner" role="note">
      <span className="demo-banner-icon" aria-hidden="true">
        <Eye />
      </span>
      <p className="demo-banner-copy">
        <strong>Demo mode</strong>
        <span>
          {notice ? notice : "You're looking at sample data. It's read-only, so nothing is saved."}
        </span>
      </p>
      {notice && onDismissNotice ? (
        <button type="button" className="demo-banner-dismiss" onClick={onDismissNotice} aria-label="Dismiss">
          <X aria-hidden="true" />
        </button>
      ) : null}
      <button type="button" className="demo-banner-exit" onClick={onExit}>
        Exit demo
      </button>
    </div>
  );
}
