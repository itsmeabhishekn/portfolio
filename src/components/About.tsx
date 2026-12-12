import { about } from "@/data/portfolio";

export function About() {
  return (
    <section id="about" className="shell grid gap-x-10 gap-y-5 pt-[clamp(3.5rem,7vw,6rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <h2 className="section-title">About</h2>
      <p className="max-w-[62ch] text-lg leading-relaxed">{about.body}</p>
    </section>
  );
}
