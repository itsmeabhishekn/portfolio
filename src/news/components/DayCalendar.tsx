"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

const pad = (n: number) => String(n).padStart(2, "0");
const monthKey = (day: string) => day.slice(0, 7);

function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

/**
 * A month of days. Days with a digest are buttons; the rest are greyed out.
 * Months before the first digest or after the newest one can't be opened.
 */
export function DayCalendar({
  days,
  selected,
  onPick,
}: {
  /** Days that have a digest, newest first. */
  days: string[];
  selected: string;
  onPick: (day: string) => void;
}) {
  const [month, setMonth] = useState(monthKey(selected));
  const available = useMemo(() => new Set(days), [days]);
  const newestMonth = monthKey(days[0] ?? selected);
  const oldestMonth = monthKey(days.at(-1) ?? selected);

  const [y, m] = month.split("-").map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7; // Monday first
  const label = first.toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <div className="news-calendar">
      <div className="news-calendar-head">
        <button
          type="button"
          onClick={() => setMonth(shiftMonth(month, -1))}
          disabled={month <= oldestMonth}
          aria-label="Previous month"
        >
          <ChevronLeft aria-hidden="true" />
        </button>
        <span aria-live="polite">{label}</span>
        <button
          type="button"
          onClick={() => setMonth(shiftMonth(month, 1))}
          disabled={month >= newestMonth}
          aria-label="Next month"
        >
          <ChevronRight aria-hidden="true" />
        </button>
      </div>
      <div className="news-calendar-grid">
        {WEEKDAYS.map((d) => (
          <span key={d} className="news-calendar-weekday" aria-hidden="true">
            {d}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`lead-${i}`} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const day = `${month}-${pad(i + 1)}`;
          const has = available.has(day);
          return (
            <button
              key={day}
              type="button"
              disabled={!has}
              aria-pressed={day === selected}
              aria-label={has ? day : `${day}, no digest`}
              onClick={() => onPick(day)}
              className="news-calendar-day"
            >
              {i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}
