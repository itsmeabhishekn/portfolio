import { experience } from "@/data/portfolio";

export function ExperienceTimeline() {
  return (
    <section id="experience" className="shell pt-[clamp(3.5rem,7vw,6rem)]">
      <h2 className="section-title">Experience</h2>
      <ol className="mt-7 border-b border-line">
        {experience.map((job) => (
          <li
            key={job.company}
            className="grid gap-x-10 gap-y-4 border-t border-line py-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
          >
            <div>
              <h3 className="text-[1.375rem] font-semibold leading-snug tracking-[-0.025em]">{job.company}</h3>
              <p className="mt-1 text-muted">
                {job.role}
                <br />
                {job.period}
              </p>
            </div>
            <div className="max-w-[72ch]">
              <ul className="list-disc space-y-2 pl-5 leading-relaxed marker:text-[var(--border-strong)]">
                {job.highlights.map((highlight) => (
                  <li key={highlight}>{highlight}</li>
                ))}
              </ul>
              {job.stack?.length ? <p className="mt-4 text-muted">{job.stack.join(", ")}</p> : null}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
