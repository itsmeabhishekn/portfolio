import Link from "next/link";
import {
  ArrowUpRight,
  BriefcaseBusiness,
  Dumbbell,
  Eye,
  Flame,
  type LucideIcon,
} from "lucide-react";
import type { SideApp } from "@/data/apps";

const icons: Record<SideApp["id"], LucideIcon> = {
  squat: Dumbbell,
  htracker: Flame,
  "job-tracker": BriefcaseBusiness,
};

function AppLink({
  app,
  href,
  className,
  children,
}: {
  app: SideApp;
  href: string;
  className: string;
  children: React.ReactNode;
}) {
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

/** One side app with "Try the demo" and "Open app". Used on /apps and the home page. */
export function AppCard({
  app,
  headingLevel = "h2",
}: {
  app: SideApp;
  /** h2 on /apps (top-level list); h3 inside a home page section. */
  headingLevel?: "h2" | "h3";
}) {
  const Icon = icons[app.id];
  const Heading = headingLevel;

  return (
    <article className="surface-card group flex flex-col p-6 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-md)]">
      <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <p className="mt-6 text-xs font-medium uppercase tracking-[0.14em] text-[var(--muted)]">
        {app.tagline}
      </p>
      <Heading className="font-display mt-1 text-2xl font-semibold tracking-tight text-[var(--foreground)]">
        {app.name}
      </Heading>
      <p className="mt-3 flex-1 text-sm leading-relaxed text-[var(--muted)]">
        {app.description}
      </p>
      <div className="mt-6 flex flex-wrap gap-2">
        <AppLink
          app={app}
          href={app.demoHref}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          <Eye className="h-4 w-4" aria-hidden="true" />
          Try the demo
        </AppLink>
        <AppLink
          app={app}
          href={app.href}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] px-4 py-2 text-sm font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--elevated)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
        >
          Open app
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </AppLink>
      </div>
    </article>
  );
}
