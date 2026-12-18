import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AppBlocks } from "@/components/AppBlocks";
import { Footer } from "@/components/Footer";
import { ThemeToggle } from "@/components/ThemeToggle";
import { APPS_HUB_PATH } from "@/data/apps";

export const metadata: Metadata = {
  title: "Apps",
  description: "Side apps: Squat, Habit Logs, the job tracker and a daily tech news digest.",
  robots: { index: false, follow: false },
  alternates: { canonical: APPS_HUB_PATH },
};

export default function AppsPage() {
  return (
    <div className="site">
      <header className="shell flex h-16 items-center justify-between">
        <Link href="/" className="inline-flex min-h-11 items-center gap-2 font-medium hover:text-accent">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Portfolio
        </Link>
        <ThemeToggle />
      </header>
      <main className="pb-16">
        <div className="shell pb-10 pt-6">
          <h1 className="text-[clamp(2.5rem,5.8vw,4.625rem)] font-semibold leading-none tracking-[-0.05em]">Apps</h1>
          <p className="mt-4 max-w-[56ch] text-[1.0625rem] leading-relaxed">
            Small production apps I build and use every day. Each has a read-only demo with sample data, so you can look
            around without an account.
          </p>
        </div>
        <AppBlocks />
      </main>
      <Footer />
    </div>
  );
}
