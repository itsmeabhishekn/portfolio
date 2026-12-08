import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  BriefcaseBusiness,
  Dumbbell,
  Eye,
  Flame,
  type LucideIcon,
} from "lucide-react";
import { APPS_HUB_PATH, sideApps, type SideApp } from "@/data/apps";
import { site } from "@/data/portfolio";

export const metadata: Metadata = {
  title: "Apps",
  description: "Side apps: Squat, Habit Logs and the job tracker.",
  robots: { index: false, follow: false },
  alternates: { canonical: APPS_HUB_PATH },
};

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

function AppCard({ app }: { app: SideApp }) {
  const Icon = icons[app.id];

  return (
    <article className="surface-card group flex flex-col p-6 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-md)]">
      <span className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <p className="mt-6 text-xs font-medium uppercase tracking-[0.14em] text-[var(--muted)]">
        {app.tagline}
      </p>
      <h2 className="font-display mt-1 text-2xl font-semibold tracking-tight text-[var(--foreground)]">
        {app.name}
      </h2>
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

export default function AppsPage() {
  return (
    <div
      className="min-h-screen"
      style={{ backgroundImage: "var(--hero-wash)" }}
    >
      <main className="mx-auto max-w-6xl px-4 pb-20 pt-[max(1.5rem,env(safe-area-inset-top))] sm:px-6 lg:px-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm font-medium text-[var(--muted)] shadow-[var(--shadow-sm)] transition-colors hover:text-[var(--foreground)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to portfolio
        </Link>

        <header className="mt-14 max-w-2xl sm:mt-20">
          <p className="text-sm font-medium tracking-wide text-[var(--accent)]">
            {site.name}
          </p>
          <h1 className="font-display mt-3 text-4xl font-semibold tracking-tight text-[var(--foreground)] sm:text-5xl">
            Apps
          </h1>
          <p className="mt-4 text-base leading-relaxed text-[var(--muted)] sm:text-lg">
            Small production apps I build and use every day. Each has a
            read-only demo with sample data, so you can look around without an
            account.
          </p>
        </header>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {sideApps.map((app) => (
            <AppCard key={app.id} app={app} />
          ))}
        </div>
      </main>
    </div>
  );
}
