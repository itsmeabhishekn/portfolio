"use client";

import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Download, MapPin } from "lucide-react";
import { useHydrated } from "@/hooks/useHydrated";
import { proofPoints, site, social } from "@/data/portfolio";

export function Hero() {
  const hydrated = useHydrated();
  const reduceMotion = useReducedMotion();
  const animate = hydrated && !reduceMotion;

  const container = {
    hidden: { opacity: animate ? 0 : 1 },
    visible: {
      opacity: 1,
      transition: animate
        ? { staggerChildren: 0.09, delayChildren: 0.05 }
        : { duration: 0 },
    },
  };

  const item = {
    hidden: { opacity: animate ? 0 : 1, y: animate ? 16 : 0 },
    visible: {
      opacity: 1,
      y: 0,
      transition: animate
        ? { duration: 0.5, ease: [0.22, 1, 0.36, 1] as const }
        : { duration: 0 },
    },
  };

  return (
    <section
      id="hero"
      className="relative overflow-hidden border-b border-[var(--border)] pb-24 pt-32 sm:pb-32 sm:pt-40"
    >
      <div
        className="pointer-events-none absolute inset-0 -z-10"
        style={{ backgroundImage: "var(--hero-wash)" }}
        aria-hidden
      />

      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <motion.div
          variants={container}
          initial={hydrated ? "hidden" : false}
          animate="visible"
          className="max-w-3xl"
        >
          <motion.p
            variants={item}
            className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--muted)] shadow-[var(--shadow-sm)]"
          >
            <span className="relative flex h-2 w-2" aria-hidden>
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--accent)] opacity-40 motion-reduce:animate-none" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--accent)]" />
            </span>
            {site.availability}
          </motion.p>

          <motion.h1
            variants={item}
            className="font-display mt-6 text-4xl font-semibold tracking-tight text-[var(--foreground)] sm:text-5xl lg:text-6xl lg:leading-[1.05]"
          >
            {site.name}{" "}
            <span className="block text-[var(--accent)]">{site.role}</span>
          </motion.h1>

          <motion.p
            variants={item}
            className="mt-6 max-w-2xl text-lg leading-relaxed text-[var(--muted)] sm:text-xl"
          >
            {site.headline}
          </motion.p>

          <motion.p
            variants={item}
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[var(--muted)]"
          >
            <MapPin className="h-4 w-4" aria-hidden />
            {site.location} · Node.js · NestJS · PostgreSQL · Kafka · Redis
          </motion.p>

          <motion.div
            variants={item}
            className="mt-10 flex flex-wrap items-center gap-3"
          >
            <a href="#projects" className="btn-primary group">
              See case studies
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </a>
            <a href={site.resumeHref} className="btn-secondary" download>
              <Download className="h-4 w-4" />
              Resume (PDF)
            </a>
            <a
              href="#contact"
              className="px-2 text-sm font-medium text-[var(--muted)] underline-offset-4 transition-colors hover:text-[var(--foreground)] hover:underline"
            >
              Get in touch
            </a>
          </motion.div>

          <motion.div
            variants={item}
            className="mt-8 flex flex-wrap gap-6 text-sm font-medium text-[var(--muted)]"
          >
            <a
              href={social.github}
              target="_blank"
              rel="me noopener"
              className="transition-colors hover:text-[var(--foreground)]"
            >
              GitHub
            </a>
            <a
              href={social.linkedin}
              target="_blank"
              rel="me noopener"
              className="transition-colors hover:text-[var(--foreground)]"
            >
              LinkedIn
            </a>
          </motion.div>
        </motion.div>

        <motion.dl
          variants={container}
          initial={hydrated ? "hidden" : false}
          animate="visible"
          className="mt-16 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--border)] shadow-[var(--shadow-sm)] lg:grid-cols-4"
        >
          {proofPoints.map((point) => (
            <motion.div
              key={point.label}
              variants={item}
              className="bg-[color-mix(in_oklab,var(--surface)_92%,transparent)] px-5 py-5 backdrop-blur-sm"
            >
              <dt className="sr-only">{point.label}</dt>
              <dd>
                <span className="font-display block text-2xl font-semibold tracking-tight text-[var(--foreground)] sm:text-3xl">
                  {point.value}
                </span>
                <span className="mt-1 block text-xs leading-snug text-[var(--muted)] sm:text-sm">
                  {point.label}
                </span>
              </dd>
            </motion.div>
          ))}
        </motion.dl>
      </div>
    </section>
  );
}
