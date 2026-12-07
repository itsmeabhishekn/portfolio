const IST = "Asia/Kolkata";

/** YYYY-MM-DD for the calendar day in India. */
export function istDay(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: IST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function addDays(day: string, delta: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + delta));
  return date.toISOString().slice(0, 10);
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Turns the date formats we meet into YYYY-MM-DD (IST):
 * "07-Dec-2026", "2026-11-19", ISO timestamps, epoch milliseconds.
 */
export function toDay(value: string | number | null | undefined): string | undefined {
  if (value === null || value === undefined || value === "") return undefined;
  if (typeof value === "number") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : istDay(date);
  }
  const text = value.trim();

  const dmy = text.match(/^(\d{1,2})[-\s/]([A-Za-z]{3})[A-Za-z]*[-\s/,]+(\d{4})$/);
  if (dmy) {
    const month = MONTHS[dmy[2].toLowerCase()];
    if (!month) return undefined;
    return `${dmy[3]}-${pad(month)}-${pad(Number(dmy[1]))}`;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;

  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? undefined : istDay(date);
}

/** Is this posting recent enough, or still open? */
export function isFresh(
  job: { postedDate?: string; deadline?: string },
  since: string,
  today: string,
): boolean {
  if (job.deadline && job.deadline < today) return false;
  if (job.postedDate) return job.postedDate >= since;
  // No posted date: keep it if it is still open, or if we simply do not know.
  return true;
}
