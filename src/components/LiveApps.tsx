import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { AppCard } from "@/components/AppCard";
import { MotionSection } from "@/components/MotionSection";
import { SectionHeading } from "@/components/SectionLabel";
import { APPS_HUB_PATH, sideApps } from "@/data/apps";

/** Home page: the side apps, straight after the hero, as working proof. */
export function LiveApps() {
  return (
    <MotionSection
      id="apps"
      className="border-b border-[var(--border)] py-16 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <SectionHeading
            eyebrow="Live apps"
            title="Things I built and use every day."
            subtitle="Each one has a read-only demo with sample data. No account needed."
          />
          <Link
            href={APPS_HUB_PATH}
            className="group inline-flex items-center gap-1.5 text-sm font-medium text-[var(--accent)] transition-colors hover:text-[var(--foreground)]"
          >
            All apps
            <ArrowRight
              className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {sideApps.map((app) => (
            <AppCard key={app.id} app={app} headingLevel="h3" />
          ))}
        </div>
      </div>
    </MotionSection>
  );
}
