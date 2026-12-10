import { formatDate } from "@/lib/format";
import styles from "./TrendBars.module.css";

export interface TrendPoint {
  key: string;
  date: string;
  value: number;
}

/**
 * Bars for one lift over time. Bars keep a fixed width (one session is a single
 * bar, not a full-width slab), and the scale starts near the lowest value so
 * small gains are visible.
 */
export function TrendBars({
  points,
  unit,
  label,
}: {
  points: readonly TrendPoint[];
  unit: string;
  label: string;
}) {
  if (points.length === 0) {
    return null;
  }
  const values = points.map((point) => point.value);
  const max = Math.max(...values);
  const min = Math.min(...values);
  const floor = points.length > 1 ? min - (max - min || max) * 0.5 : 0;
  const span = max - floor || 1;
  const first = points[0];
  const last = points.at(-1);

  return (
    <figure className={styles.figure}>
      <div className={styles.bars} role="img" aria-label={label}>
        {points.map((point, index) => (
          <span
            key={point.key}
            className={styles.bar}
            data-latest={index === points.length - 1 || undefined}
            style={{ height: `${Math.max(8, ((point.value - floor) / span) * 100)}%` }}
            title={`${formatDate(point.date)}: ${point.value} ${unit}`}
          />
        ))}
      </div>
      <figcaption className={styles.axis}>
        {first ? <span>{formatDate(first.date)}</span> : null}
        {points.length > 1 && last ? <span>{formatDate(last.date)}</span> : null}
      </figcaption>
      {points.length === 1 ? (
        <p className={styles.hint}>Log this lift again to see a trend.</p>
      ) : null}
    </figure>
  );
}
