/**
 * Building blocks for long-form articles in src/content/writing/. Plain
 * server components: no client JavaScript, and they reflow on phones.
 */
import type { ReactNode } from "react";

export function H2({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="font-display mt-16 scroll-mt-24 text-2xl font-semibold tracking-tight text-[var(--foreground)] first:mt-0 sm:text-[1.75rem]">
      <a href={`#${id}`} className="hover:text-[var(--accent)]">
        {children}
      </a>
    </h2>
  );
}

export function H3({ children }: { children: ReactNode }) {
  return <h3 className="font-display mt-10 text-lg font-semibold text-[var(--foreground)] sm:text-xl">{children}</h3>;
}

export function P({ children }: { children: ReactNode }) {
  return <p className="mt-5 text-[15px] leading-[1.8] text-[var(--muted)] sm:text-base [&_strong]:text-[var(--foreground)]">{children}</p>;
}

/** Inline code: a file, a metric, a command. */
export function C({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-md bg-[var(--elevated)] px-1.5 py-0.5 font-mono text-[0.85em] text-[var(--foreground)] [overflow-wrap:anywhere]">
      {children}
    </code>
  );
}

/** A code block. `title` names the file or the language. */
export function Pre({ title, children }: { title?: string; children: string }) {
  return (
    <figure className="mt-6 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--elevated)]">
      {title ? (
        <figcaption className="border-b border-[var(--border)] px-4 py-2 font-mono text-xs text-[var(--muted)]">{title}</figcaption>
      ) : null}
      <pre className="overflow-x-auto px-4 py-3.5 text-[13px] leading-relaxed text-[var(--foreground)]">
        <code className="font-mono">{children.replace(/^\n+|\n+$/g, "")}</code>
      </pre>
    </figure>
  );
}

export function Ul({ children }: { children: ReactNode }) {
  return (
    <ul className="mt-5 space-y-2.5 text-[15px] leading-relaxed text-[var(--muted)] sm:text-base [&_strong]:text-[var(--foreground)]">
      {children}
    </ul>
  );
}

export function Li({ children }: { children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" aria-hidden />
      <span className="min-w-0">{children}</span>
    </li>
  );
}

export function Ol({ children }: { children: ReactNode }) {
  return (
    <ol className="mt-5 list-decimal space-y-2.5 pl-6 text-[15px] leading-relaxed text-[var(--muted)] marker:font-semibold marker:text-[var(--accent)] sm:text-base [&_strong]:text-[var(--foreground)]">
      {children}
    </ol>
  );
}

/** A highlighted aside. "lesson" is for what a mistake taught me. */
export function Callout({ tone = "note", title, children }: { tone?: "note" | "lesson"; title: string; children: ReactNode }) {
  const lesson = tone === "lesson";
  return (
    <aside
      className={`mt-6 rounded-xl border-l-4 px-4 py-3.5 text-[15px] leading-relaxed text-[var(--foreground)] ${
        lesson ? "border-[var(--squat-strong)] bg-[var(--squat-soft)]" : "border-[var(--accent)] bg-[var(--accent-soft)]"
      }`}
    >
      <p className="font-semibold">{title}</p>
      <div className="mt-1.5 [&_p]:mt-2 [&_p:first-child]:mt-0">{children}</div>
    </aside>
  );
}

export function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="mt-6 overflow-x-auto rounded-xl border border-[var(--border)]">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="bg-[var(--elevated)] text-[var(--foreground)]">
          <tr>
            {head.map((cell) => (
              <th key={cell} scope="col" className="px-4 py-2.5 font-semibold">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="text-[var(--muted)]">
          {rows.map((row, i) => (
            <tr key={i} className="border-t border-[var(--border)] align-top">
              {row.map((cell, j) => (
                <td key={j} className={`px-4 py-2.5 leading-relaxed ${j === 0 ? "font-medium text-[var(--foreground)]" : ""}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
