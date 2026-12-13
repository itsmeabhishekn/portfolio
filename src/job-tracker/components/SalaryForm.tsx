"use client";

import { useState, type FormEvent } from "react";
import { salaryLine } from "@job-tracker/lib/salary";
import type { Profile } from "@job-tracker/lib/types";

export type Pay = Pick<Profile, "previous_ctc" | "expected_ctc_min" | "expected_ctc_max">;

const FIELDS: [keyof Pay, string][] = [
  ["previous_ctc", "Previous package (LPA)"],
  ["expected_ctc_min", "Expected from (LPA)"],
  ["expected_ctc_max", "Expected up to (LPA)"],
];

/** Your pay, for posts that ask for it. */
export function SalaryForm({ pay, onSave }: { pay: Pay; onSave: (pay: Pay) => Promise<boolean> }) {
  const [text, setText] = useState(() => Object.fromEntries(FIELDS.map(([key]) => [key, String(pay[key] ?? "")])));
  const [saving, setSaving] = useState(false);
  const typed = Object.fromEntries(FIELDS.map(([key]) => [key, Number(text[key]) > 0 ? Number(text[key]) : null])) as Pay;
  const saved = salaryLine(pay);
  const changed = FIELDS.some(([key]) => typed[key] !== (pay[key] ?? null));

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    await onSave(typed);
    setSaving(false);
  }

  return (
    <form className="jt-salary" onSubmit={(event) => void submit(event)}>
      <strong>Your salary</strong>
      <p className="jt-meta">Added to an email only when the post asks for it.</p>
      <div className="jt-salary-fields">
        {FIELDS.map(([key, label]) => (
          <label key={key}>
            {label}
            <input
              type="number"
              inputMode="decimal"
              min={0.1}
              max={999}
              step="any"
              value={text[key]}
              onChange={(event) => setText((all) => ({ ...all, [key]: event.target.value }))}
            />
          </label>
        ))}
        <button type="submit" className="jt-btn" disabled={saving || !changed}>
          {saving ? "Saving…" : "Save salary"}
        </button>
      </div>
      <p className="jt-meta">
        {salaryLine(typed) ? `The email will say: "${salaryLine(typed)}"` : saved ? "Save to remove your salary from new drafts." : "Not filled in yet."}
      </p>
    </form>
  );
}
