"use client";

import { useState, type ReactNode } from "react";
import { Download, RefreshCw, SlidersHorizontal } from "lucide-react";
import { relativeTime, sourceLabel, type Filters } from "@job-tracker/lib/board";
import { STATUSES, STATUS_LABELS, type CrawlRun, type JobStatus } from "@job-tracker/lib/types";

export type View = "board" | "table" | "ready" | "unfit";

type Props = {
  summaryBar: ReactNode;
  view: View;
  onView: (view: View) => void;
  unfitCount: number;
  /** Drafts waiting for your review. */
  readyCount: number;
  filters: Filters;
  onFilters: (update: (current: Filters) => Filters) => void;
  sources: string[];
  defaultMinScore: number;
  hiddenByScore: number;
  /** New jobs hidden right now by the "Posted" filter. */
  hiddenByAge: number;
  /** Closed postings hidden right now (deadline passed, not applied). */
  hiddenClosed: number;
  runs: CrawlRun[];
  now: number;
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
        {active
          ? `Crawl ${RUN_LABELS[run.status].toLowerCase()}…`
          : run.status === "succeeded"
            ? `Crawled ${when}, ${run.jobs_new} new`
            : `Crawled ${when}: ${RUN_LABELS[run.status].toLowerCase()}`}
      </summary>
      <div className="jt-run-body">
        <p>
          {run.jobs_new} new of {run.jobs_found} found. {run.trigger === "manual" ? "Started from the board" : "Daily schedule"} · requested {relativeTime(run.requested_at, now)}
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
  /** Phones keep the detailed filters behind a button; wider screens always show them. */
  const [filtersOpen, setFiltersOpen] = useState(false);

  return (
    <section className="jt-toolbar">
      <div className="jt-toolbar-row">
        <div className="jt-segment" role="group" aria-label="View">
          <button type="button" aria-pressed={props.view === "board"} onClick={() => props.onView("board")}>
            Board
          </button>
          <button type="button" aria-pressed={props.view === "table"} onClick={() => props.onView("table")}>
            Table
          </button>
          <button type="button" aria-pressed={props.view === "ready"} onClick={() => props.onView("ready")}>
            Ready to send{props.readyCount > 0 ? ` (${props.readyCount})` : ""}
          </button>
          <button type="button" aria-pressed={props.view === "unfit"} onClick={() => props.onView("unfit")}>
            Not a fit{props.unfitCount > 0 ? ` (${props.unfitCount})` : ""}
          </button>
        </div>

        <input
          type="search"
          className="jt-search"
          placeholder="Search title, company, skill, notes"
          value={filters.search}
          onChange={(event) => set("search", event.target.value)}
          aria-label="Search"
        />
        <button
          type="button"
          hidden={props.view === "ready"}
          className="jt-btn jt-btn-ghost jt-filters-toggle"
          aria-expanded={filtersOpen}
          aria-controls="jt-filters"
          onClick={() => setFiltersOpen((open) => !open)}
        >
          <SlidersHorizontal size={16} aria-hidden /> Filters
        </button>
      </div>

      <div className="jt-toolbar-row">
        {props.summaryBar}
        <div className={`jt-toolbar-actions ${filtersOpen ? "is-open" : ""}`}>
          <CrawlStatus run={props.runs[0]} now={props.now} />
          <button className="jt-icon-btn" type="button" onClick={props.onRefresh} aria-label="Refresh" title="Reload the board from the database">
            <RefreshCw size={16} aria-hidden />
          </button>
          <button className="jt-btn jt-btn-ghost" type="button" onClick={props.onExport} disabled={props.exportCount === 0}>
            <Download size={16} aria-hidden /> CSV ({props.exportCount})
          </button>
        </div>
      </div>

      <div id="jt-filters" hidden={props.view === "ready"} className={`jt-filters ${filtersOpen ? "is-open" : ""}`}>
        {props.view === "table" ? (
          <select value={filters.status} onChange={(event) => set("status", event.target.value as JobStatus | "all")} aria-label="Status">
            <option value="all">All statuses</option>
            {STATUSES.filter((status) => status !== "not_interested").map((status) => (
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
        <select
          value={filters.country}
          onChange={(event) => set("country", event.target.value as Filters["country"])}
          aria-label="Country"
        >
          <option value="">All countries</option>
          <option value="india">India</option>
          <option value="australia">Australia</option>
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
          <option value="Bengaluru" />
          <option value="Gurugram" />
          <option value="Pune" />
          <option value="Hyderabad" />
          <option value="Sydney" />
          <option value="Newcastle" />
          <option value="Remote" />
        </datalist>
        {/* Age and score only sort out New jobs, so they do nothing in "Not a fit". */}
        {props.view !== "unfit" ? (
          <>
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
          </>
        ) : null}
        {props.hiddenByAge > 0 ? (
          <button type="button" className="jt-link" onClick={() => set("postedWithin", null)}>
            Show {props.hiddenByAge} older
          </button>
        ) : null}
        {props.hiddenByScore > 0 ? (
          <button type="button" className="jt-link" onClick={() => set("minScore", 0)}>
            Show {props.hiddenByScore} low-score
          </button>
        ) : props.view !== "unfit" && filters.minScore !== props.defaultMinScore ? (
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
        ) : props.view !== "unfit" && filters.showClosed ? (
          <button type="button" className="jt-link" onClick={() => set("showClosed", false)}>
            Hide closed
          </button>
        ) : null}
      </div>
    </section>
  );
}
