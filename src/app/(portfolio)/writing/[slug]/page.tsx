import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Footer } from "@/components/Footer";
import { JsonLd } from "@/components/JsonLd";
import { WritingHeader } from "@/components/writing/WritingHeader";
import { articleContent } from "@/content/writing";
import { articleBySlug, articlePath, articles, formatDate } from "@/data/writing";
import { site } from "@/data/portfolio";
import { getSiteUrl, OG_IMAGE } from "@/lib/seo";

// Static export: only the slugs below exist.
export const dynamicParams = false;

export function generateStaticParams() {
  return articles.map((article) => ({ slug: article.slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = articleBySlug((await params).slug);
  if (!article) return {};
  const url = articlePath(article.slug);
  return {
    title: article.title,
    description: article.summary,
    keywords: article.tags,
    alternates: { canonical: url },
    // openGraph replaces the parent's object, so the image is set again here.
    openGraph: {
      type: "article",
      url,
      title: article.title,
      description: article.summary,
      publishedTime: article.published,
      authors: [site.name],
      tags: article.tags,
      images: [OG_IMAGE],
    },
  };
}

export default async function ArticlePage({ params }: Props) {
  const article = articleBySlug((await params).slug);
  const content = article ? articleContent[article.slug] : undefined;
  if (!article || !content) notFound();
  const { Content, toc } = content;
  const siteUrl = getSiteUrl().replace(/\/$/, "");

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "TechArticle",
          headline: article.title,
          description: article.summary,
          datePublished: article.published,
          keywords: article.tags.join(", "),
          url: `${siteUrl}${articlePath(article.slug)}`,
          author: { "@type": "Person", name: site.name, url: `${siteUrl}/` },
        }}
      />
      <WritingHeader back={{ href: "/writing/", label: "All writing" }} />

      <main>
        <section className="border-b border-[var(--border)] pb-12 pt-14 sm:pb-16 sm:pt-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <p className="text-sm font-medium text-[var(--accent)]">
              <time dateTime={article.published}>{formatDate(article.published)}</time> · {article.readingMinutes} min read
            </p>
            <h1 className="font-display mt-4 max-w-4xl text-4xl font-semibold tracking-tight text-[var(--foreground)] sm:text-5xl">
              {article.title}
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-[var(--muted)]">{article.summary}</p>
            <ul className="mt-6 flex flex-wrap gap-1.5" aria-label="Topics">
              {article.tags.map((tag) => (
                <li key={tag} className="rounded-full bg-[var(--elevated)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)]">
                  {tag}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[13rem_1fr] lg:gap-16 lg:px-8">
          <aside className="hidden lg:block">
            <nav aria-label="On this page" className="sticky top-24">
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-[var(--muted)]">On this page</p>
              <ul className="mt-4 space-y-2 border-l border-[var(--border)] text-sm">
                {toc.map((item) => (
                  <li key={item.id}>
                    <a
                      href={`#${item.id}`}
                      className="-ml-px block border-l border-transparent pl-4 text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--foreground)]"
                    >
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </aside>

          <article className="min-w-0 max-w-3xl">
            <Content />
            <div className="mt-16 border-t border-[var(--border)] pt-10">
              <Link href="/writing/" className="inline-flex items-center gap-2 text-sm font-medium text-[var(--muted)] hover:text-[var(--foreground)]">
                <ArrowLeft className="h-4 w-4" aria-hidden />
                All writing
              </Link>
            </div>
          </article>
        </div>
      </main>
      <Footer />
    </>
  );
}
