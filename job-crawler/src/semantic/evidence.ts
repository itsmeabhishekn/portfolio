/**
 * Short pieces of my own work that job posts are compared with. They come from
 * the portfolio's data files, so the site and the crawler never disagree.
 * Contact details are never read.
 */
export type Evidence = {
  id: string;
  /** Shown to a person: where this comes from. */
  source: string;
  /** Embedded, and shown as the match. */
  text: string;
};

type ExperienceEntry = { company: string; highlights: string[] };
type CaseStudy = {
  slug: string;
  title: string;
  summary: string;
  stack: string[];
  decisions: { title: string; body: string }[];
};

export function buildEvidence(experience: ExperienceEntry[], caseStudies: CaseStudy[]): Evidence[] {
  const work = experience.flatMap((entry) =>
    entry.highlights.map((text, i) => ({
      id: `work:${entry.company}:${i}`,
      source: entry.company,
      text,
    })),
  );
  const projects = caseStudies.flatMap((study) => [
    {
      id: `project:${study.slug}:summary`,
      source: study.title,
      text: `${study.summary} Built with ${study.stack.join(", ")}.`,
    },
    ...study.decisions.map((decision, i) => ({
      id: `project:${study.slug}:decision:${i}`,
      source: study.title,
      text: `${decision.title}. ${decision.body}`,
    })),
  ]);
  return [...work, ...projects];
}

export async function loadEvidence(): Promise<Evidence[]> {
  // Computed paths: these files belong to the Next.js app and its tsconfig, not this one.
  const data = (file: string) => import(new URL(`../../../src/data/${file}`, import.meta.url).href);
  const [portfolio, studies] = await Promise.all([data("portfolio.ts"), data("case-studies.ts")]);
  return buildEvidence(portfolio.experience as ExperienceEntry[], studies.caseStudies as CaseStudy[]);
}
