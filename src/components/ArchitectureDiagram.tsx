import { ArrowDown } from "lucide-react";
import type { DiagramLayer } from "@/data/case-studies";

/**
 * Layered architecture diagram built from data: each layer is a labelled band
 * of boxes, with an arrow to the next. Plain HTML, so it reflows on phones and
 * screen readers get it as a list.
 */
export function ArchitectureDiagram({ layers }: { layers: DiagramLayer[] }) {
  return (
    <ol className="relative rounded-2xl border border-[var(--border)] bg-[var(--elevated)] p-4 sm:p-6">
      {layers.map((layer, index) => (
        <li key={layer.label}>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-sm)]">
            <p className="font-[family-name:var(--font-mono)] text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--accent)]">
              {layer.label}
            </p>
            <ul className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]">
              {layer.nodes.map((node) => (
                <li
                  key={node.name}
                  className="rounded-lg border border-[var(--border-strong)] bg-[color-mix(in_oklab,var(--accent)_4%,var(--surface))] px-3.5 py-3"
                >
                  <p className="text-sm font-semibold text-[var(--foreground)]">{node.name}</p>
                  {node.detail ? (
                    <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">{node.detail}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
          {index < layers.length - 1 ? (
            <div className="flex justify-center py-2 text-[var(--accent)]" aria-hidden>
              <ArrowDown className="h-5 w-5" />
            </div>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
