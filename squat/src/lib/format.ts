import type { WeightUnit } from "@/types/domain";
import { formatWeight, getWeightUnit } from "@/lib/units";

/** A weight in the lifter's unit (stored in kg). */
export function formatKg(value: number): string {
  return formatWeight(value);
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) {
    return `${rest}m`;
  }
  return `${hours}h ${rest}m`;
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(iso));
}

export function formatRelativeDate(iso: string, now = new Date()): string {
  const date = new Date(iso);
  const startToday = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const startThat = Date.UTC(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  );
  const diffDays = Math.round((startToday - startThat) / 86_400_000);

  if (diffDays === 0) {
    return "Today";
  }
  if (diffDays === 1) {
    return "Yesterday";
  }

  return formatDate(iso);
}

export function greetingForHour(hour: number): string {
  if (hour < 12) {
    return "Good morning";
  }
  if (hour < 18) {
    return "Good afternoon";
  }
  return "Good evening";
}

/**
 * A past lift as one line: sets at the same weight are grouped, e.g.
 * "100 kg × 5, 5, 4 · 90 kg × 8". Pass working sets only; warm-ups are noise here.
 */
export function formatPreviousSets(
  sets: readonly { weightKg: number | null; reps: number | null }[],
  unit: WeightUnit = getWeightUnit(),
): string {
  const groups: { weight: number | null; reps: number[] }[] = [];
  for (const set of sets) {
    if (set.reps === null) {
      continue;
    }
    const last = groups.at(-1);
    if (last && last.weight === set.weightKg) {
      last.reps.push(set.reps);
    } else {
      groups.push({ weight: set.weightKg, reps: [set.reps] });
    }
  }
  return groups
    .map(
      (group) =>
        `${group.weight === null ? "—" : formatWeight(group.weight, unit)} × ${group.reps.join(", ")}`,
    )
    .join(" · ");
}

export function formatRepTarget(
  target: number | { min: number; max: number },
): string {
  if (typeof target === "number") {
    return `${target} reps`;
  }
  return `${target.min}–${target.max} reps`;
}

export function firstName(displayName: string): string {
  const [name] = displayName.split(" ");
  return name ?? displayName;
}
