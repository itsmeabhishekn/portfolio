import { useSearchParams } from "react-router-dom";
import { formatWeight, formatWeightDelta, getWeightUnit, toDisplay } from "@/lib/units";
import { TrendBars } from "@/components/charts/TrendBars";
import { LoadError } from "@/components/feedback/LoadError";
import { Skeleton } from "@/components/feedback/Spinner";
import { Card, CardLink, EmptyState, PageHeader, Tabs } from "@/components/ui";
import { paths } from "@/config/paths";
import { ResumeWorkoutButton } from "@/features/workouts/ResumeWorkoutButton";
import { useAsyncValue } from "@/hooks/useAsyncValue";
import { formatDate, formatDuration, formatKg } from "@/lib/format";
import { api } from "@/services/api";
import { loadFailureCopy } from "@/services/api/client";
import type {
  ExerciseProgress,
  PersonalRecord,
  WorkoutHistoryItem,
} from "@/types/domain";
import styles from "./pages.module.css";

type ProgressTab = "sessions" | "strength" | "volume";

const TABS: readonly ProgressTab[] = ["sessions", "strength", "volume"];

/** Bars shown per lift: enough to see a trend on a phone. */
const CHART_POINTS = 12;

function parseTab(value: string | null): ProgressTab {
  return TABS.find((tab) => tab === value) ?? "sessions";
}

async function loadProgress() {
  const [history, progress] = await Promise.all([
    api.progress.listHistory(),
    api.progress.getProgress(),
  ]);
  return { history, records: progress.records, series: progress.series };
}

const signedKg = (kg: number): string => formatWeightDelta(kg);

function SessionList({ items }: { items: readonly WorkoutHistoryItem[] }) {
  if (items.length === 0) {
    return (
      <EmptyState
        title="No sessions yet"
        body="Completed workouts show up here with their date, duration, sets, and volume."
      />
    );
  }

  return (
    <div className={styles.grid}>
      {items.map((item) => (
        <div key={item.session.id} className={styles.sessionItem}>
          <CardLink to={paths.workoutSession(item.session.id)}>
            <div className={styles.cardTitleRow}>
              <h2 className="t-exercise">{item.session.name}</h2>
              <span className="t-secondary">
                {formatDate(item.session.completedAt ?? item.session.startedAt)}
              </span>
            </div>
            <p className={`t-secondary ${styles.clamp}`}>
              {item.exerciseNames.join(" · ") || "No sets logged"}
            </p>
            <div className={styles.cardMeta}>
              <span>
                {item.setCount} {item.setCount === 1 ? "set" : "sets"}
              </span>
              <span>{formatKg(item.volumeKg)}</span>
              {item.session.durationMinutes ? (
                <span>{formatDuration(item.session.durationMinutes)}</span>
              ) : null}
            </div>
          </CardLink>
          {item.session.canResume ? (
            <ResumeWorkoutButton
              sessionId={item.session.id}
              name={item.session.name}
            />
          ) : null}
        </div>
      ))}
    </div>
  );
}

function StrengthPanel({
  series,
  records,
}: {
  series: readonly ExerciseProgress[];
  records: readonly PersonalRecord[];
}) {
  if (series.length === 0) {
    return (
      <EmptyState
        title="No strength data"
        body="Estimated one-rep max trends appear after you complete workouts."
      />
    );
  }

  return (
    <div className={styles.stack}>
      <div className={styles.grid}>
        {series.map((entry) => {
          const points = entry.points.slice(-CHART_POINTS);
          const latest = points.at(-1);
          const first = points[0];
          const change =
            latest && first && points.length > 1
              ? latest.estimated1RmKg - first.estimated1RmKg
              : null;
          return (
            <Card key={entry.exerciseId}>
              <div className={styles.cardTitleRow}>
                <h2 className="t-exercise">{entry.exerciseName}</h2>
                <span className={styles.metric}>
                  {latest ? toDisplay(latest.estimated1RmKg) : "—"}
                  <small> {getWeightUnit()}</small>
                </span>
              </div>
              <p className="t-secondary">
                Estimated 1RM
                {change !== null && change !== 0 ? (
                  <span className={change > 0 ? styles.up : styles.down}>
                    {" "}
                    {signedKg(change)}
                  </span>
                ) : null}
              </p>
              <div className={styles.chartSpace}>
                <TrendBars
                  label={`${entry.exerciseName} estimated 1RM by session`}
                  unit={getWeightUnit()}
                  points={points.map((point) => ({
                    key: point.sessionId,
                    date: point.date,
                    value: toDisplay(point.estimated1RmKg),
                  }))}
                />
              </div>
            </Card>
          );
        })}
      </div>

      {records.length > 0 ? (
        <section className={styles.section} aria-labelledby="records-heading">
          <h2 className="t-section" id="records-heading">
            Personal records
          </h2>
          <Card className={styles.table}>
            <ul>
              {records.map((record) => (
                <li key={record.exerciseId} className={styles.tableRow}>
                  <span className={styles.tableName}>{record.exerciseName}</span>
                  <span className={styles.tableValue}>
                    {formatWeight(record.weightKg)} × {record.reps}
                  </span>
                  <span className={styles.tableNote}>
                    {formatDate(record.achievedAt)}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      ) : null}
    </div>
  );
}

function VolumePanel({ series }: { series: readonly ExerciseProgress[] }) {
  if (series.length === 0) {
    return (
      <EmptyState
        title="No volume data"
        body="Volume per lift (weight × reps) appears after you complete workouts."
      />
    );
  }

  return (
    <div className={styles.grid}>
      {series.map((entry) => {
        const points = entry.points.slice(-CHART_POINTS);
        const latest = points.at(-1);
        const previous = points.at(-2);
        return (
          <Card key={entry.exerciseId}>
            <div className={styles.cardTitleRow}>
              <h2 className="t-exercise">{entry.exerciseName}</h2>
              <span className={styles.metric}>
                {formatKg(latest?.volumeKg ?? 0)}
              </span>
            </div>
            <p className="t-secondary">
              Last session
              {previous && latest ? (
                <span
                  className={
                    latest.volumeKg >= previous.volumeKg ? styles.up : styles.down
                  }
                >
                  {" "}
                  {signedKg(latest.volumeKg - previous.volumeKg)}
                </span>
              ) : null}
            </p>
            <div className={styles.chartSpace}>
              <TrendBars
                label={`${entry.exerciseName} volume by session`}
                unit={getWeightUnit()}
                points={points.map((point) => ({
                  key: point.sessionId,
                  date: point.date,
                  value: toDisplay(point.volumeKg),
                }))}
              />
            </div>
          </Card>
        );
      })}
    </div>
  );
}

export function ProgressPage() {
  const [params, setParams] = useSearchParams();
  const tab = parseTab(params.get("tab"));
  const { data, error, loading, reload } = useAsyncValue(loadProgress, "progress", {
    cache: true,
  });

  if (loading) {
    return (
      <div className={styles.stack} aria-busy="true">
        <Skeleton width="40%" height="2rem" />
        <Skeleton height="5rem" />
        <Skeleton height="12rem" />
      </div>
    );
  }

  if (error || !data) {
    const copy = loadFailureCopy(error);
    return <LoadError title="Couldn't load progress." body={copy.body} onRetry={reload} />;
  }

  const totalVolume = data.history.reduce((sum, item) => sum + item.volumeKg, 0);

  return (
    <div>
      <PageHeader
        title="Progress"
        description="What you have lifted, session by session."
      />

      <dl className={styles.summary}>
        <div>
          <dt className="t-meta">Workouts</dt>
          <dd>{data.history.length}</dd>
        </div>
        <div>
          <dt className="t-meta">Volume</dt>
          <dd>
            {formatKg(totalVolume).replace(` ${getWeightUnit()}`, "")}
            <span className={styles.unit}> {getWeightUnit()}</span>
          </dd>
        </div>
        <div>
          <dt className="t-meta">Records</dt>
          <dd>{data.records.length}</dd>
        </div>
      </dl>

      <Tabs
        label="Progress views"
        value={tab}
        onChange={(next) => setParams({ tab: next }, { replace: true })}
        items={[
          {
            id: "sessions",
            label: "Sessions",
            panel: <SessionList items={data.history} />,
          },
          {
            id: "strength",
            label: "Strength",
            panel: <StrengthPanel series={data.series} records={data.records} />,
          },
          {
            id: "volume",
            label: "Volume",
            panel: <VolumePanel series={data.series} />,
          },
        ]}
      />
    </div>
  );
}
