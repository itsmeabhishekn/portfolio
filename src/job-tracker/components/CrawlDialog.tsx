"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

type Props = {
  /** From Settings; what the morning crawl uses. */
  defaultDays: number;
  onClose: () => void;
  onRun: (days: number) => void;
};

/** Asks how far back to look before "Run crawl now". */
export function CrawlDialog({ defaultDays, onClose, onRun }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [days, setDays] = useState(String(defaultDays));

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    onRun(Number(days));
    onClose();
  }

  return (
    <dialog ref={dialog} className="jt-dialog" aria-labelledby="jt-crawl-title" onClose={onClose}>
      <form onSubmit={submit}>
        <h2 id="jt-crawl-title">Run crawl now</h2>
        <label className="jt-dialog-comment">
          Posted in the last (days)
          <input type="number" min={1} max={60} step={1} required value={days} onChange={(event) => setDays(event.target.value)} />
        </label>
        <p className="jt-meta">
          For this run only. The morning crawl uses {defaultDays} {defaultDays === 1 ? "day" : "days"}; change that in Settings.
        </p>
        <div className="jt-dialog-actions">
          <button type="button" className="jt-btn jt-btn-ghost" onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="jt-btn">
            Start crawl
          </button>
        </div>
      </form>
    </dialog>
  );
}
