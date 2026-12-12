import { Download } from "lucide-react";
import { site } from "@/data/portfolio";

export function Hero() {
  return (
    <section
      id="hero"
      className="rise shell flex flex-wrap items-end gap-x-16 gap-y-6 pb-[clamp(2rem,4vw,3.25rem)] pt-[clamp(1.75rem,4.4vw,3.75rem)]"
    >
      <h1 className="min-w-0 flex-[999_1_35rem] text-balance text-[clamp(2.5rem,5.8vw,4.625rem)] font-semibold leading-none tracking-[-0.05em]">
        {site.heroTitle}
      </h1>
      <div className="min-w-0 flex-[1_1_20rem]">
        <p className="mb-5 max-w-[42ch] text-[1.0625rem] leading-relaxed">{site.heroLead}</p>
        <div className="flex flex-wrap gap-2.5">
          <a href="#contact" className="btn-primary">
            Get in touch
          </a>
          <a href={site.resumeHref} download className="btn-secondary">
            <Download className="size-4" aria-hidden="true" />
            Resume (PDF)
          </a>
        </div>
      </div>
    </section>
  );
}
