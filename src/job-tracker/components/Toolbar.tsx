"use client";

import { Download, LayoutGrid, Play, RefreshCw, Rows3 } from "lucide-react";
import { relativeTime, sourceLabel, type Filters } from "@job-tracker/lib/board";
import { STATUSES, STATUS_LABELS, type CrawlRun, type JobStatus } from "@job-tracker/lib/types";

type Props = {
  view: "board" | "table";
  onView: (view: "board" | "table") => void;
  filters: Filters;
  onFilters: (update: (current: Filters) => Filters) => void;
  sources: string[];
  defaultMinScore: number;
  hiddenByScore: number;
  /** Closed postings hidden right now (deadline passed, not applied). */
  hiddenClosed: number;
  runs: CrawlRun[];
  now: number;
  busy: boolean;
  onRunCrawl: () => void;
  onRefresh: () => void;
  onExport: () => void;
  exportCount: number;
};

const RUN_LABELS: Record<CrawlRun["status"], string> = {
  queued: "Queued",
  running: "Running",
  succeeded: "Done",
  partial: "Done with errors",
  failed: "Failed",
};

export function CrawlStatus({ run, now }: { run: CrawlRun | undefined; now: number }) {
  if (!run) return <span className="jt-run">No crawl has run yet</span>;
  const active = run.status === "queued" || run.status === "running";
  const errors = Object.entries(run.errors ?? {});
  const when = relativeTime(run.finished_at ?? run.started_at ?? run.requested_at, now);
  return (
    <details className={`jt-run is-${run.status}`}>
      <summary>
        <span className="jt-run-dot" aria-hidden />
        {active ? `Crawl ${RUN_LABELS[run.status].toLowerCase()}…` : `Last crawl ${when}: ${RUN_LABELS[run.status]}`}
        {!active ? ` · ${run.jobs_new} new of ${run.jobs_found}` : null}
      </summary>
      <div className="jt-run-body">
        <p>
          {run.trigger === "manual" ? "Started from the board" : "Daily schedule"} · requested {relativeTime(run.requested_at, now)}
          {run.run_url ? (
            <>
              {" · "}
              <a href={run.run_url} target="_blank" rel="noreferrer">
                GitHub log
              </a>
            </>
          ) : null}
        </p>
        {Object.keys(run.source_stats ?? {}).length > 0 ? (
          <table>
            <thead>
              <tr>
                <th>Source</th>
                <th>Found</th>
                <th>Kept</th>
                <th>New</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(run.source_stats).map(([source, stats]) => (
                <tr key={source}>
                  <td>{sourceLabel(source)}</td>
                  <td>{stats.found}</td>
                  <td>{stats.kept}</td>
                  <td>{stats.new}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {errors.length > 0 ? (
          <ul className="jt-run-errors">
            {errors.map(([source, error]) => (
              <li key={source}>
                <strong>{sourceLabel(source)}:</strong> {error}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </details>
  );
}

export function Toolbar(props: Props) {
  const { filters, onFilters } = props;
  const set = <K extends keyof Filters>(key: K, value: Filters[K]) => onFilters((current) => ({ ...current, [key]: value }));
  const latest = props.runs[0];
  const crawlActive = latest?.status === "queued" || latest?.status === "running";

  return (
    <section className="jt-toolbar">
      <div className="jt-toolbar-row">
        <div className="jt-segment" role="group" aria-label="View">
          <button type="button" aria-pressed={props.view === "board"} onClick={() => props.onView("board")}>
            <LayoutGrid size={15} aria-hidden /> Board
          </button>
          <button type="button" aria-pressed={props.view === "table"} onClick={() => props.onView("table")}>
            <Rows3 size={15} aria-hidden /> Table
          </button>
        </div>

        <CrawlStatus run={latest} now={props.now} />

        <div className="jt-toolbar-actions">
          <button className="jt-btn jt-btn-ghost" type="button" onClick={props.onRefresh} title="Reload the board from the database">
            <RefreshCw size={15} aria-hidden /> Refresh
          </button>
          <button className="jt-btn jt-btn-ghost" type="button" onClick={props.onExport} disabled={props.exportCount === 0}>
            <Download size={15} aria-hidden /> CSV ({props.exportCount})
          </button>
          <button
            className="jt-btn"
            type="button"
            onClick={props.onRunCrawl}
            disabled={props.busy || crawlActive}
            title="Crawl every source now and update the listing"
          >
            <Play size={15} aria-hidden /> {crawlActive ? "Crawling…" : "Run crawl now"}
          </button>
        </div>
      </div>

      <div className="jt-filters">
        <input
          type="search"
          placeholder="Search title, company, skill, notes"
          value={filters.search}
          onChange={(event) => set("search", event.target.value)}
          aria-label="Search"
        />
        {props.view === "table" ? (
          <select value={filters.status} onChange={(event) => set("status", event.target.value as JobStatus | "all")} aria-label="Status">
            <option value="all">All statuses</option>
            {STATUSES.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        ) : null}
        <select value={filters.source} onChange={(event) => set("source", event.target.value)} aria-label="Source">
          <option value="">All sources</option>
          {props.sources.map((source) => (
            <option key={source} value={source}>
              {sourceLabel(source)}
            </option>
          ))}
        </select>
        <input
          type="text"
          placeholder="Location"
          value={filters.location}
          onChange={(event) => set("location", event.target.value)}
          aria-label="Location"
          list="jt-locations"
        />
        <datalist id="jt-locations">
          <option value="Kochi" />
          <option value="Trivandrum" />
          <option value="Remote" />
        </datalist>
        <select
          value={filters.postedWithin ?? ""}
          onChange={(event) => set("postedWithin", event.target.value ? Number(event.target.value) : null)}
          aria-label="Posted"
        >
          <option value="">Posted any time</option>
          <option value="1">Last 24 hours</option>
          <option value="3">Last 3 days</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
        </select>
        <label className="jt-score-filter">
          Score ≥ {filters.minScore}
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={filters.minScore}
            onChange={(event) => set("minScore", Number(event.target.value))}
          />
        </label>
        {props.hiddenByScore > 0 ? (
          <button type="button" className="jt-link" onClick={() => set("minScore", 0)}>
            Show {props.hiddenByScore} low-score
          </button>
        ) : filters.minScore !== props.defaultMinScore ? (
          <button type="button" className="jt-link" onClick={() => set("minScore", props.defaultMinScore)}>
            Hide under {props.defaultMinScore}
          </button>
        ) : null}
        {props.hiddenClosed > 0 ? (
          <button
            type="button"
            className="jt-link"
            title="Deadline passed and not applied to. Hidden, not deleted."
            onClick={() => set("showClosed", true)}
          >
            Show {props.hiddenClosed} closed
          </button>
        ) : filters.showClosed ? (
          <button type="button" className="jt-link" onClick={() => set("showClosed", false)}>
            Hide closed
          </button>
        ) : null}
      </div>
    </section>
  );
}
