import { contact } from "@/data/portfolio";

/** Opens the dark band that Footer closes, so render them next to each other. */
export function Contact() {
  return (
    <section id="contact" className="on-color bg-[var(--band)] text-white">
      <div className="shell pb-8 pt-[clamp(3rem,6vw,5.25rem)]">
        <h2 className="mb-6 max-w-[20ch] text-[clamp(2.25rem,5vw,3.875rem)] font-semibold leading-[1.02] tracking-[-0.045em]">
          Hiring for a backend or platform role?
        </h2>
        <div className="flex flex-wrap gap-x-10 gap-y-1 text-[clamp(1.125rem,2.2vw,1.5rem)] font-medium">
          <a href={`mailto:${contact.email}`} className="inline-flex min-h-11 items-center underline underline-offset-[6px] [overflow-wrap:anywhere]">
            {contact.email}
          </a>
          <a href={`tel:${contact.phone.replace(/\s/g, "")}`} className="inline-flex min-h-11 items-center underline underline-offset-[6px]">
            {contact.phone}
          </a>
        </div>
      </div>
    </section>
  );
}
