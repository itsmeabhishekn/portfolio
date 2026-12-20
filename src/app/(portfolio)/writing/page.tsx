import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Footer } from "@/components/Footer";
import { WritingHeader } from "@/components/writing/WritingHeader";
import { articlePath, articles, formatDate } from "@/data/writing";
import { site } from "@/data/portfolio";
import { OG_IMAGE } from "@/lib/seo";

const description = "Engineering write-ups: how parts of this site were built, what broke, and what it taught me.";

export const metadata: Metadata = {
  title: "Writing",
  description,
  alternates: { canonical: "/writing/" },
  openGraph: { type: "website", url: "/writing/", title: `Writing by ${site.name}`, description, images: [OG_IMAGE] },
};

export default function WritingIndex() {
  const newestFirst = [...articles].sort((a, b) => b.published.localeCompare(a.published));
  return (
    <>
      <WritingHeader back={{ href: "/", label: "Home" }} />
      <main className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
        <h1 className="font-display text-4xl font-semibold tracking-tight text-[var(--foreground)] sm:text-5xl">Writing</h1>
        <p className="mt-5 max-w-2xl text-lg leading-relaxed text-[var(--muted)]">{description}</p>
        <ul className="mt-12 border-b border-[var(--border)]">
          {newestFirst.map((article) => (
            <li key={article.slug} className="border-t border-[var(--border)]">
              <Link href={articlePath(article.slug)} className="group block py-8">
                <p className="text-sm text-[var(--muted)]">
                  <time dateTime={article.published}>{formatDate(article.published)}</time> · {article.readingMinutes} min read
                </p>
                <h2 className="font-display mt-2 max-w-3xl text-2xl font-semibold tracking-tight text-[var(--foreground)] group-hover:text-[var(--accent)]">
                  {article.title}
                </h2>
                <p className="mt-3 max-w-3xl leading-relaxed text-[var(--muted)]">{article.summary}</p>
                <span className="mt-4 inline-flex items-center gap-2 font-medium text-[var(--foreground)] group-hover:text-[var(--accent)]">
                  Read
                  <ArrowRight className="arrow size-4.5" aria-hidden="true" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </main>
      <Footer />
    </>
  );
}
