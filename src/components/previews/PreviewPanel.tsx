/** The white sheet a preview sits on, rising out of its colour block. */
export function PreviewPanel({
  title,
  status,
  children,
}: {
  title: string;
  status: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-[19.5rem] rounded-t-2xl bg-surface px-[1.125rem] pb-5 pt-[1.125rem] text-ink">
      <div className="mb-2 flex justify-between gap-3 font-semibold">
        <span>{title}</span>
        <span className="tabular-nums" aria-live="polite">
          {status}
        </span>
      </div>
      {children}
    </div>
  );
}

/** One tappable row with a checkbox. `tone` picks the app's colour. */
export function TickRow({
  on,
  tone,
  onToggle,
  children,
}: {
  on: boolean;
  tone: "habits" | "squat";
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onToggle}
      className="flex min-h-12 w-full cursor-pointer items-center gap-3 border-t border-line text-left text-[0.9375rem]"
    >
      <span
        aria-hidden="true"
        className="flex size-6.5 flex-none items-center justify-center rounded-lg border-2 transition-colors"
        style={
          on
            ? { background: `var(--${tone}-strong)`, borderColor: `var(--${tone}-strong)`, color: "var(--on-strong)" }
            : { borderColor: "var(--border-strong)" }
        }
      >
        {on ? (
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="pop">
            <path d="M2.5 7.5l3 3 6-7" />
          </svg>
        ) : null}
      </span>
      {children}
    </button>
  );
}
