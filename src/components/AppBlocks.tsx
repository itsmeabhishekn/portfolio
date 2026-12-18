import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { sideApps, type SideApp } from "@/data/apps";
import { demoJobs } from "@job-tracker/lib/demo-data";
import { HabitsPreview } from "@/components/previews/HabitsPreview";
import { JobsPreview } from "@/components/previews/JobsPreview";
import { NewsPreview } from "@/components/previews/NewsPreview";
import { SquatPreview } from "@/components/previews/SquatPreview";

const FIELD: Record<SideApp["id"], string> = {
  "job-tracker": "var(--jobs)",
  htracker: "var(--habits)",
  squat: "var(--squat)",
  news: "var(--news)",
};

/** Picked at build time, so the home page doesn't ship the whole sample board. */
const newJobs = demoJobs("2026-12-12")
  .filter((job) => job.status === "new")
  .sort((a, b) => b.match_score - a.match_score)
  .slice(0, 3)
  .map((job) => ({
    id: job.id,
    title: job.title,
    company: [job.company?.name, job.location].filter(Boolean).join(", "),
    score: job.match_score,
    reasons: job.match_reasons,
  }));

function Preview({ id }: { id: SideApp["id"] }) {
  if (id === "job-tracker") return <JobsPreview jobs={newJobs} />;
  if (id === "htracker") return <HabitsPreview />;
  if (id === "news") return <NewsPreview />;
  return <SquatPreview />;
}

function AppLink({ app, href, className, children }: { app: SideApp; href: string; className: string; children: React.ReactNode }) {
  // Squat is a separate Vite build, so it needs a full page load.
  return app.spa ? (
    <a href={href} className={className}>
      {children}
    </a>
  ) : (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}

/** The side apps as colour blocks, each with a working miniature. Home page and /apps/. */
export function AppBlocks() {
  return (
    <div className="grid lg:grid-cols-3">
      {sideApps.map((app) => (
        <section
          key={app.id}
          aria-labelledby={`app-${app.id}`}
          // Tech news is public and reads wider: it takes a whole row under the other three.
          className={`flex min-w-0 flex-col px-[clamp(1rem,2.5vw,2rem)] pt-7 ${app.open ? "lg:col-span-3 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-x-[clamp(1rem,2.5vw,2rem)]" : ""}`}
          style={{ background: FIELD[app.id], color: "var(--on-field)" }}
        >
          <div className="on-color">
            <h2 id={`app-${app.id}`} className="text-[1.75rem] font-semibold leading-tight tracking-[-0.03em]">
              {app.name}
            </h2>
            <p className="mt-1 max-w-[36ch]">{app.description}</p>
            <div className="mb-4 mt-1 flex flex-wrap gap-x-6">
              {app.open ? (
                <AppLink app={app} href={app.href} className="inline-flex min-h-11 items-center gap-2 font-semibold underline-offset-4 hover:underline">
                  Read today&apos;s digest
                  <ArrowRight className="arrow size-4.5" aria-hidden="true" />
                </AppLink>
              ) : (
                <>
                  <AppLink app={app} href={app.demoHref} className="inline-flex min-h-11 items-center gap-2 font-semibold underline-offset-4 hover:underline">
                    Try the demo
                    <ArrowRight className="arrow size-4.5" aria-hidden="true" />
                  </AppLink>
                  <AppLink app={app} href={app.href} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
                    Sign in
                  </AppLink>
                </>
              )}
            </div>
          </div>
          <div className="grid flex-1">
            <Preview id={app.id} />
          </div>
        </section>
      ))}
    </div>
  );
}
