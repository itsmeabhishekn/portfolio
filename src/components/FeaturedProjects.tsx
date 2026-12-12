import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { caseStudies, caseStudyPath } from "@/data/case-studies";

/** Work about one of the apps carries that app's colour. */
const MARK: Record<string, string> = {
  squat: "var(--squat-mark)",
  "job-crawler": "var(--jobs-mark)",
  "habit-logs": "var(--habits-mark)",
};

export function FeaturedProjects() {
  return (
    <section id="projects" className="shell">
      <h2 className="section-title">The engineering behind them</h2>
      <ul className="mt-7 border-b border-line">
        {caseStudies.map((study) => (
          <li key={study.slug} className="border-t border-line">
            <Link
              href={caseStudyPath(study.slug)}
              className="group grid gap-x-10 gap-y-2 py-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-baseline"
            >
              <h3 className="flex items-center gap-3 text-[1.375rem] font-semibold leading-snug tracking-[-0.025em]">
                <span
                  aria-hidden="true"
                  className="size-4.5 flex-none rounded-md"
                  style={{ background: MARK[study.slug] ?? "var(--foreground)" }}
                />
                {study.title}
              </h3>
              <div className="flex flex-col gap-x-10 gap-y-2 lg:flex-row lg:items-baseline lg:justify-between">
                <div className="max-w-[68ch]">
                  <p>{study.hook}</p>
                  <p className="mt-1 text-muted">{study.stack.slice(0, 4).join(", ")}</p>
                </div>
                <span className="inline-flex flex-none items-center gap-2 font-medium group-hover:text-accent">
                  Case study
                  <ArrowRight className="arrow size-4.5" aria-hidden="true" />
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
