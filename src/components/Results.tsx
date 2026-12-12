import { proofPoints } from "@/data/portfolio";

/** Figures from production work, straight after the apps. */
export function Results() {
  return (
    <section aria-label="Results from past roles" className="shell py-[clamp(2.75rem,6vw,4.75rem)]">
      <dl className="grid gap-x-9 gap-y-7 sm:grid-cols-2 lg:grid-cols-4">
        {proofPoints.map((point) => (
          <div key={point.label} className="flex flex-col-reverse justify-end">
            <dt className="text-muted">{point.label}</dt>
            <dd className="text-[3.25rem] font-semibold leading-[1.1] tracking-[-0.045em]">{point.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
