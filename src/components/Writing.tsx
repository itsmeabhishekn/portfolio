import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { articlePath, articles, formatDate } from "@/data/writing";

/** The newest write-ups, in the same list style as the case studies. */
export function Writing() {
  const newest = [...articles].sort((a, b) => b.published.localeCompare(a.published)).slice(0, 3);
  return (
    <section id="writing" className="shell pt-[clamp(3.5rem,7vw,6rem)]">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h2 className="section-title">Writing</h2>
        <Link href="/writing/" className="text-link font-medium">
          All writing
        </Link>
      </div>
      <ul className="mt-7 border-b border-line">
        {newest.map((article) => (
          <li key={article.slug} className="border-t border-line">
            <Link
              href={articlePath(article.slug)}
              className="group grid gap-x-10 gap-y-2 py-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-baseline"
            >
              <h3 className="text-[1.375rem] font-semibold leading-snug tracking-[-0.025em]">{article.title}</h3>
              <div className="flex flex-col gap-x-10 gap-y-2 lg:flex-row lg:items-baseline lg:justify-between">
                <div className="max-w-[68ch]">
                  <p>{article.summary}</p>
                  <p className="mt-1 text-muted">
                    <time dateTime={article.published}>{formatDate(article.published)}</time> · {article.readingMinutes} min read
                  </p>
                </div>
                <span className="inline-flex flex-none items-center gap-2 font-medium group-hover:text-accent">
                  Read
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
