import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, ArrowUpRight, Briefcase, Download, Eye, MessageCircle } from "lucide-react";
import { ArchitectureDiagram } from "@/components/ArchitectureDiagram";
import { Footer } from "@/components/Footer";
import { caseStudies, caseStudyBySlug, caseStudyPath } from "@/data/case-studies";
import { contact, site } from "@/data/portfolio";
import { OG_IMAGE } from "@/lib/seo";

// Static export: only the slugs below exist.
export const dynamicParams = false;

export function generateStaticParams() {
  return caseStudies.map((study) => ({ slug: study.slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const study = caseStudyBySlug((await params).slug);
  if (!study) return {};
  const url = caseStudyPath(study.slug);
  return {
    title: `${study.title} · Case study`,
    description: study.summary,
    alternates: { canonical: url },
    // openGraph replaces the parent's object, so the image is set again here.
    openGraph: {
      type: "article",
      url,
      title: `${study.title}, a case study by ${site.name}`,
      description: study.summary,
      images: [OG_IMAGE],
    },
  };
}

/** Squat lives outside Next.js, so its links need a full page load. */
function AppAnchor({ href, className, children }: { href: string; className: string; children: React.ReactNode }) {
  return href.startsWith("/squat") ? (
    <a href={href} className={className}>
      {children}
    </a>
  ) : (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24">
      <h2 id={`${id}-title`} className="font-display text-2xl font-semibold tracking-tight text-[var(--foreground)]">
        {title}
      </h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2.5 text-[15px] leading-relaxed text-[var(--muted)]">
      {items.map((item) => (
        <li key={item} className="flex gap-3">
          <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" aria-hidden />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

export default async function CaseStudyPage({ params }: Props) {
  const study = caseStudyBySlug((await params).slug);
  if (!study) notFound();

  const index = caseStudies.indexOf(study);
  const next = caseStudies[(index + 1) % caseStudies.length];
  const toc = [
    { id: "problem", label: "Problem" },
    { id: "architecture", label: "Architecture" },
    { id: "decisions", label: "Key decisions" },
    ...(study.highlights.length ? [{ id: "highlights", label: "Highlights" }] : []),
    ...(study.next.length ? [{ id: "next", label: "What's next" }] : []),
    { id: "ask", label: "Ask me about" },
  ];

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[color-mix(in_oklab,var(--surface)_88%,transparent)] backdrop-blur-md">
        <div data-nosnippet="">
        <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link
            href="/#projects"
            className="inline-flex items-center gap-2 text-sm font-medium text-[var(--muted)] transition-colors hover:text-[var(--foreground)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            All projects
          </Link>
          <div className="flex items-center gap-2">
            <a href={site.resumeHref} download className="btn-secondary px-3.5! py-2! text-sm">
              <Download className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Resume</span>
            </a>
            <a href={`mailto:${contact.email}`} className="btn-primary px-3.5! py-2! text-sm">
              <MessageCircle className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Contact</span>
            </a>
          </div>
        </nav>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden border-b border-[var(--border)] pb-14 pt-14 sm:pb-20 sm:pt-20">
          <div className="pointer-events-none absolute inset-0 -z-10" style={{ backgroundImage: "var(--hero-wash)" }} aria-hidden />
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <p className="inline-flex items-center gap-2 text-sm font-medium text-[var(--accent)]">
              <Briefcase className="h-4 w-4" aria-hidden />
              {study.kind} · Case study
            </p>
            <h1 className="font-display mt-4 max-w-3xl text-4xl font-semibold tracking-tight text-[var(--foreground)] sm:text-5xl">
              {study.title}
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-[var(--muted)]">{study.summary}</p>
            <p className="mt-4 text-sm text-[var(--muted)]">
              <span className="font-medium text-[var(--foreground)]">Role:</span> {study.role}
            </p>

            {study.links.demo || study.links.live ? (
              <div className="mt-8 flex flex-wrap gap-3">
                {study.links.demo ? (
                  <AppAnchor href={study.links.demo} className="btn-primary">
                    <Eye className="h-4 w-4" aria-hidden />
                    Open the read-only demo
                  </AppAnchor>
                ) : null}
                {study.links.live && study.links.live !== "/" ? (
                  <AppAnchor href={study.links.live} className="btn-secondary">
                    Open the app
                    <ArrowUpRight className="h-4 w-4" aria-hidden />
                  </AppAnchor>
                ) : null}
              </div>
            ) : null}

            <dl className="mt-12 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--border)] sm:grid-cols-4">
              {study.facts.map((fact) => (
                <div key={fact.label} className="bg-[var(--surface)] px-5 py-4">
                  <dt className="sr-only">{fact.label}</dt>
                  <dd>
                    <span className="font-display block text-2xl font-semibold tracking-tight text-[var(--foreground)]">{fact.value}</span>
                    <span className="mt-1 block text-xs leading-snug text-[var(--muted)]">{fact.label}</span>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[13rem_1fr] lg:gap-16 lg:px-8">
          <aside className="hidden lg:block">
            <nav aria-label="On this page" className="sticky top-24">
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-[var(--muted)]">On this page</p>
              <ul className="mt-4 space-y-2 border-l border-[var(--border)] text-sm">
                {toc.map((item) => (
                  <li key={item.id}>
                    <a href={`#${item.id}`} className="-ml-px block border-l border-transparent pl-4 text-[var(--muted)] transition-colors hover:border-[var(--accent)] hover:text-[var(--foreground)]">
                      {item.label}
                    </a>
                  </li>
                ))}
              </ul>
              <p className="mt-8 text-xs font-medium uppercase tracking-[0.14em] text-[var(--muted)]">Stack</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {study.stack.map((tech) => (
                  <span key={tech} className="rounded-full bg-[var(--elevated)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)]">
                    {tech}
                  </span>
                ))}
              </div>
            </nav>
          </aside>

          <article className="min-w-0 max-w-3xl space-y-16">
            <Section id="problem" title="The problem">
              <p className="text-[15px] leading-[1.8] text-[var(--muted)] sm:text-base">{study.problem}</p>
              {study.fromWork ? (
                <p className="mt-5 rounded-xl border-l-4 border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-3 text-sm leading-relaxed text-[var(--foreground)]">
                  <span className="font-semibold">From industry work: </span>
                  {study.fromWork}
                </p>
              ) : null}
            </Section>

            <Section id="architecture" title="Architecture">
              <ArchitectureDiagram layers={study.architecture} />
            </Section>

            <Section id="decisions" title="Key decisions and trade-offs">
              <div className="space-y-4">
                {study.decisions.map((decision, i) => (
                  <div key={decision.title} className="surface-card p-5 sm:p-6">
                    <p className="font-[family-name:var(--font-mono)] text-xs font-medium text-[var(--accent)]">
                      Decision {String(i + 1).padStart(2, "0")}
                    </p>
                    <h3 className="font-display mt-2 text-lg font-semibold text-[var(--foreground)]">{decision.title}</h3>
                    <p className="mt-2 text-[15px] leading-relaxed text-[var(--muted)]">{decision.body}</p>
                    <p className="mt-4 rounded-lg bg-[var(--elevated)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--foreground)]">
                      <span className="font-semibold">Trade-off: </span>
                      {decision.tradeoff}
                    </p>
                  </div>
                ))}
              </div>
            </Section>

            {study.highlights.length ? (
              <Section id="highlights" title="Highlights">
                <Bullets items={study.highlights} />
              </Section>
            ) : null}

            {study.next.length ? (
              <Section id="next" title="What I'd do next">
                <Bullets items={study.next} />
              </Section>
            ) : null}

            <Section id="ask" title="Ask me about">
              <p className="text-[15px] text-[var(--muted)]">Topics I&apos;m happy to go deep on in an interview:</p>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {study.askMeAbout.map((topic) => (
                  <li key={topic} className="rounded-xl border border-dashed border-[var(--border-strong)] px-4 py-3 text-sm font-medium text-[var(--foreground)]">
                    {topic}
                  </li>
                ))}
              </ul>
            </Section>

            <div className="flex flex-col gap-4 border-t border-[var(--border)] pt-10 sm:flex-row sm:items-center sm:justify-between">
              <Link href="/#projects" className="inline-flex items-center gap-2 text-sm font-medium text-[var(--muted)] hover:text-[var(--foreground)]">
                <ArrowLeft className="h-4 w-4" aria-hidden />
                All projects
              </Link>
              <Link
                href={caseStudyPath(next.slug)}
                className="group inline-flex items-center gap-2 text-right text-sm font-medium text-[var(--foreground)] hover:text-[var(--accent)]"
              >
                <span>
                  <span className="block text-xs font-normal text-[var(--muted)]">Next case study</span>
                  {next.title}
                </span>
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </div>
          </article>
        </div>
      </main>
      <Footer />
    </>
  );
}
