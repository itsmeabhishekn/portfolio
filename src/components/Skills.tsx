import { education, skillGroups } from "@/data/portfolio";

/** Skills, then education under the same plain layout. */
export function Skills() {
  return (
    <>
      <section id="skills" className="shell pt-[clamp(3.5rem,7vw,6rem)]">
        <h2 className="section-title">Skills</h2>
        <dl className="mt-7 grid gap-x-11 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
          {skillGroups.map((group) => (
            <div key={group.title}>
              <dt className="font-semibold">{group.title}</dt>
              <dd className="mt-0.5 text-muted">{group.items.join(", ")}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section id="education" className="shell py-[clamp(3.5rem,7vw,6rem)]">
        <h2 className="section-title">Education</h2>
        <ul className="mt-7 grid gap-x-11 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
          {education.map((entry) => (
            <li key={entry.id}>
              <h3 className="font-semibold">{entry.degree}</h3>
              <p className="mt-0.5 text-muted">{entry.institution}</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
