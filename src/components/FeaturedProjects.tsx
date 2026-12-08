"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, Eye } from "lucide-react";
import { useHydrated } from "@/hooks/useHydrated";
import { MotionSection } from "@/components/MotionSection";
import { SectionHeading } from "@/components/SectionLabel";
import { caseStudies, caseStudyPath, type CaseStudy } from "@/data/case-studies";

/** The two flagship backend projects get the large cards. */
const FEATURED = new Set(["squat", "job-crawler"]);

function DemoLink({ study, className }: { study: CaseStudy; className: string }) {
  if (!study.links.demo) return null;
  // Squat is a separate Vite app: plain <a> for a full page load.
  return study.links.demo.startsWith("/squat") ? (
    <a href={study.links.demo} className={className}>
      <Eye className="h-4 w-4" aria-hidden />
      Live demo
    </a>
  ) : (
    <Link href={study.links.demo} className={className}>
      <Eye className="h-4 w-4" aria-hidden />
      Live demo
    </Link>
  );
}

function StudyCard({ study, large, index }: { study: CaseStudy; large: boolean; index: number }) {
  const hydrated = useHydrated();

  return (
    <motion.article
      initial={hydrated ? { opacity: 0, y: 16 } : false}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-10%" }}
      transition={{ delay: hydrated ? index * 0.05 : 0, duration: 0.45, ease: [0.22, 1, 0.36, 1] as const }}
      className={`surface-card group flex flex-col p-6 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-md)] ${
        large ? "sm:p-8 lg:col-span-3" : "lg:col-span-2"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-medium text-[var(--accent)]">
          {study.kind}
        </span>
        {study.links.demo ? (
          <span className="rounded-full border border-[var(--border)] px-2.5 py-1 text-xs font-medium text-[var(--muted)]">
            Live demo
          </span>
        ) : null}
      </div>

      <h3 className={`font-display mt-4 font-semibold tracking-tight text-[var(--foreground)] ${large ? "text-2xl sm:text-[1.75rem]" : "text-xl"}`}>
        {study.title}
      </h3>
      <p className="mt-2 text-sm leading-relaxed text-[var(--muted)] sm:text-[15px]">
        {large ? study.summary : study.tagline}
      </p>

      {large ? (
        <dl className="mt-6 grid grid-cols-2 gap-3">
          {study.facts.slice(0, 4).map((fact) => (
            <div key={fact.label} className="rounded-xl bg-[var(--elevated)] px-3.5 py-3">
              <dt className="sr-only">{fact.label}</dt>
              <dd>
                <span className="font-display block text-xl font-semibold text-[var(--foreground)]">{fact.value}</span>
                <span className="mt-0.5 block text-xs leading-snug text-[var(--muted)]">{fact.label}</span>
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      <div className="mt-6 flex flex-wrap gap-1.5">
        {study.stack.slice(0, large ? 8 : 5).map((tech) => (
          <span key={tech} className="rounded-full bg-[var(--elevated)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)]">
            {tech}
          </span>
        ))}
      </div>

      <div className="mt-auto flex flex-wrap gap-2 pt-7">
        <Link
          href={caseStudyPath(study.slug)}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
        >
          Read case study
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
        <DemoLink
          study={study}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] px-4 py-2 text-sm font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--elevated)]"
        />
      </div>
    </motion.article>
  );
}

export function FeaturedProjects() {
  const featured = caseStudies.filter((s) => FEATURED.has(s.slug));
  const rest = caseStudies.filter((s) => !FEATURED.has(s.slug));

  return (
    <MotionSection id="projects" className="border-b border-[var(--border)] py-20 sm:py-28">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          eyebrow="Projects"
          title="Systems I've built and run"
          subtitle="Each one has a write-up covering the problem, architecture, trade-offs and what I'd do next. Most have a read-only live demo too, no sign-up needed."
        />

        <div className="mt-14 grid gap-6 lg:grid-cols-6">
          {featured.map((study, i) => (
            <StudyCard key={study.slug} study={study} large index={i} />
          ))}
          {rest.map((study, i) => (
            <StudyCard key={study.slug} study={study} large={false} index={i + featured.length} />
          ))}
        </div>
      </div>
    </MotionSection>
  );
}
