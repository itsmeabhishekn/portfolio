import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AppCard } from "@/components/AppCard";
import { APPS_HUB_PATH, sideApps } from "@/data/apps";
import { site } from "@/data/portfolio";

export const metadata: Metadata = {
  title: "Apps",
  description: "Side apps: Squat, Habit Logs and the job tracker.",
  robots: { index: false, follow: false },
  alternates: { canonical: APPS_HUB_PATH },
};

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
