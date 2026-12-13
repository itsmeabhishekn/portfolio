"use client";

import { useState, type FormEvent } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { sourceLabel } from "@job-tracker/lib/board";
import { salaryLine } from "@job-tracker/lib/salary";
import type { Profile, WatchlistEntry } from "@job-tracker/lib/types";

const ALL_SOURCES = ["infopark", "technopark", "cutshort", "instahyre", "shine", "himalayas", "greenhouse", "lever", "ashby", "careers"];

type Kind = "careers" | "greenhouse" | "lever" | "ashby";
type Row = { name: string; kind: Kind; target: string };

const toRows = (watchlist: WatchlistEntry[]): Row[] =>
  watchlist.map((entry) => ({
    name: entry.name,
    kind: entry.ats ?? "careers",
    target: entry.ats ? entry.slug ?? "" : entry.careers_url ?? "",
  }));

const fromRows = (rows: Row[]): WatchlistEntry[] =>
  rows
    .filter((row) => row.name.trim() && row.target.trim())
    .map((row) =>
      row.kind === "careers"
        ? { name: row.name.trim(), careers_url: row.target.trim() }
        : { name: row.name.trim(), ats: row.kind, slug: row.target.trim() },
    );

const list = (text: string) =>
  text
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);

const numberText = (value: number | null | undefined) => (value ? String(value) : "");
const toNumber = (text: string) => (Number(text) > 0 ? Number(text) : null);

type Props = {
  profile: Profile;
  onClose: () => void;
  onSave: (patch: Partial<Profile>) => Promise<boolean>;
};

export function ProfileSettings({ profile, onClose, onSave }: Props) {
  const [keywords, setKeywords] = useState(profile.keywords.join(", "));
  const [core, setCore] = useState(profile.core_skills.join(", "));
  const [learning, setLearning] = useState(profile.learning_skills.join(", "));
  const [locations, setLocations] = useState(profile.locations.join(", "));
  const [excluded, setExcluded] = useState(profile.excluded_companies.join("\n"));
  const [remoteOk, setRemoteOk] = useState(profile.remote_ok);
  const [expMin, setExpMin] = useState(profile.exp_min);
  const [expMax, setExpMax] = useState(profile.exp_max);
  const [minScore, setMinScore] = useState(profile.min_score);
  const [lookback, setLookback] = useState(profile.lookback_days);
  const [previousCtc, setPreviousCtc] = useState(numberText(profile.previous_ctc));
  const [expectedMin, setExpectedMin] = useState(numberText(profile.expected_ctc_min));
  const [expectedMax, setExpectedMax] = useState(numberText(profile.expected_ctc_max));
  const [sources, setSources] = useState<string[]>(profile.sources);
  const [rows, setRows] = useState<Row[]>(toRows(profile.watchlist));
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    const pay = {
      previous_ctc: toNumber(previousCtc),
      expected_ctc_min: toNumber(expectedMin),
      expected_ctc_max: toNumber(expectedMax),
    };
    const ok = await onSave({
      keywords: list(keywords),
      core_skills: list(core),
      learning_skills: list(learning),
      locations: list(locations),
      excluded_companies: list(excluded),
      remote_ok: remoteOk,
      exp_min: Math.min(expMin, expMax),
      exp_max: Math.max(expMin, expMax),
      min_score: minScore,
      lookback_days: lookback,
      ...pay,
      sources,
      watchlist: fromRows(rows),
    });
    setSaving(false);
    if (ok) onClose();
  }

  const updateRow = (index: number, patch: Partial<Row>) => setRows((current) => current.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return (
    <div className="jt-drawer-backdrop" onClick={onClose}>
      <form className="jt-drawer jt-settings" onSubmit={(event) => void submit(event)} onClick={(event) => event.stopPropagation()}>
        <header className="jt-drawer-head">
          <div>
            <p className="jt-kicker">Search profile</p>
            <h2>Settings</h2>
            <p className="jt-drawer-sub">Used by the crawler from its next run. Existing jobs are rescored when they are seen again.</p>
          </div>
          <button type="button" className="jt-icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>

        <section className="jt-drawer-section jt-form">
          <label>
            Search keywords <span className="jt-cell-sub">sent to job sites; a title must contain one</span>
            <textarea rows={2} value={keywords} onChange={(e) => setKeywords(e.target.value)} />
          </label>
          <label>
            Your skills <span className="jt-cell-sub">full weight in the score</span>
            <textarea rows={2} value={core} onChange={(e) => setCore(e.target.value)} />
          </label>
          <label>
            Learning <span className="jt-cell-sub">half weight</span>
            <input value={learning} onChange={(e) => setLearning(e.target.value)} />
          </label>
          <label>
            Locations
            <input value={locations} onChange={(e) => setLocations(e.target.value)} />
          </label>
          <label className="jt-check">
            <input type="checkbox" checked={remoteOk} onChange={(e) => setRemoteOk(e.target.checked)} /> Remote jobs (India) count as a location match
          </label>
          <div className="jt-form-row">
            <label>
              Experience from
              <input type="number" min={0} max={30} value={expMin} onChange={(e) => setExpMin(Number(e.target.value))} />
            </label>
            <label>
              to (years)
              <input type="number" min={0} max={30} value={expMax} onChange={(e) => setExpMax(Number(e.target.value))} />
            </label>
            <label>
              Hide under score
              <input type="number" min={0} max={100} value={minScore} onChange={(e) => setMinScore(Number(e.target.value))} />
            </label>
            <label>
              Posts from the last (days)
              <input type="number" min={1} max={60} value={lookback} onChange={(e) => setLookback(Number(e.target.value))} />
            </label>
          </div>
          <label>
            Excluded companies <span className="jt-cell-sub">one per line</span>
            <textarea rows={3} value={excluded} onChange={(e) => setExcluded(e.target.value)} />
          </label>
        </section>

        <section className="jt-drawer-section jt-form">
          <h3>Salary for application emails</h3>
          <p className="jt-meta">Added only when a post asks for it. You see it in the draft before anything is sent.</p>
          <div className="jt-form-row jt-form-row-3">
            <label>
              Previous package (LPA)
              <input type="number" min={0.1} max={999} step="any" value={previousCtc} onChange={(e) => setPreviousCtc(e.target.value)} />
            </label>
            <label>
              Expected from (LPA)
              <input type="number" min={0.1} max={999} step="any" value={expectedMin} onChange={(e) => setExpectedMin(e.target.value)} />
            </label>
            <label>
              Expected up to (LPA)
              <input type="number" min={0.1} max={999} step="any" value={expectedMax} onChange={(e) => setExpectedMax(e.target.value)} />
            </label>
          </div>
          <p className="jt-meta">
            {salaryLine({ previous_ctc: toNumber(previousCtc), expected_ctc_min: toNumber(expectedMin), expected_ctc_max: toNumber(expectedMax) }) ||
              "The line for the email appears here."}
          </p>
        </section>

        <section className="jt-drawer-section">
          <h3>Sources</h3>
          <div className="jt-source-checks">
            {ALL_SOURCES.map((source) => (
              <label key={source} className="jt-check">
                <input
                  type="checkbox"
                  checked={sources.includes(source)}
                  onChange={(e) => setSources((current) => (e.target.checked ? [...current, source] : current.filter((s) => s !== source)))}
                />
                {sourceLabel(source)}
              </label>
            ))}
          </div>
        </section>

        <section className="jt-drawer-section">
          <h3>Company watchlist</h3>
          <p className="jt-meta">Careers page URL, or the board slug for Greenhouse / Lever / Ashby (e.g. jobs.lever.co/<strong>slug</strong>).</p>
          <div className="jt-watchlist">
            {rows.map((row, index) => (
              <div key={index} className="jt-watch-row">
                <input placeholder="Company" value={row.name} onChange={(e) => updateRow(index, { name: e.target.value })} aria-label="Company" />
                <select value={row.kind} onChange={(e) => updateRow(index, { kind: e.target.value as Kind })} aria-label="Type">
                  <option value="careers">Careers page</option>
                  <option value="greenhouse">Greenhouse</option>
                  <option value="lever">Lever</option>
                  <option value="ashby">Ashby</option>
                </select>
                <input
                  placeholder={row.kind === "careers" ? "https://company.com/careers" : "board slug"}
                  value={row.target}
                  onChange={(e) => updateRow(index, { target: e.target.value })}
                  aria-label={row.kind === "careers" ? "Careers URL" : "Board slug"}
                />
                <button type="button" className="jt-icon-btn" onClick={() => setRows((current) => current.filter((_, i) => i !== index))} aria-label={`Remove ${row.name}`}>
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
            <button type="button" className="jt-btn jt-btn-ghost" onClick={() => setRows((current) => [...current, { name: "", kind: "careers", target: "" }])}>
              <Plus size={15} aria-hidden /> Add company
            </button>
          </div>
        </section>

        <footer className="jt-settings-foot">
          <button type="button" className="jt-btn jt-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="jt-btn" disabled={saving}>
            {saving ? "Saving…" : "Save settings"}
          </button>
        </footer>
      </form>
    </div>
  );
}
