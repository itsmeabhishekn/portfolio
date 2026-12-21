import { useState, type InputHTMLAttributes } from "react";
import { cx } from "@/lib/cx";
import styles from "./Input.module.css";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
}

export function Input({
  label,
  hint,
  id,
  className,
  ...props
}: InputProps) {
  const inputId = id ?? label.replace(/\s+/g, "-").toLowerCase();

  return (
    <label className={styles.field} htmlFor={inputId}>
      <span className={styles.label}>{label}</span>
      <input id={inputId} className={cx(styles.input, className)} {...props} />
      {hint ? <span className="t-secondary">{hint}</span> : null}
    </label>
  );
}

export interface NumberInputProps {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  disabled?: boolean;
  integer?: boolean;
}

/** What can be on the way to a number: "", "102", "102.", ".5". */
const PARTIAL_DECIMAL = /^\d*\.?\d*$/;
const PARTIAL_INTEGER = /^\d*$/;

export function NumberInput({
  label,
  value,
  onChange,
  min = 0,
  max = 999,
  step = 1,
  suffix,
  disabled = false,
  integer = false,
}: NumberInputProps) {
  const inputId = `${label.replace(/\s+/g, "-").toLowerCase()}-number`;
  // While the field has focus it shows exactly what was typed, so "102." can
  // become "102.5". The number is still reported on every keystroke.
  const [typed, setTyped] = useState<string | null>(null);

  const nudge = (direction: 1 | -1) => {
    const current = value ?? 0;
    const next = Number((current + direction * step).toFixed(integer ? 0 : 2));
    setTyped(null);
    onChange(Math.min(max, Math.max(min, next)));
  };

  return (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={inputId}>
        {label}
        {suffix ? <span className={styles.suffix}> · {suffix}</span> : null}
      </label>
      <div className={styles.numberWrap}>
        <button
          type="button"
          className={styles.step}
          aria-label={`Decrease ${label}`}
          disabled={disabled}
          onClick={() => nudge(-1)}
        >
          −
        </button>
        <input
          id={inputId}
          className={styles.input}
          inputMode={integer ? "numeric" : "decimal"}
          enterKeyHint="done"
          autoComplete="off"
          type="text"
          disabled={disabled}
          value={typed ?? (value === null ? "" : String(value))}
          onFocus={() => setTyped(value === null ? "" : String(value))}
          onBlur={() => setTyped(null)}
          onChange={(event) => {
            // Some keyboards type a comma for the decimal point.
            const raw = event.target.value.replace(",", ".");
            if (!(integer ? PARTIAL_INTEGER : PARTIAL_DECIMAL).test(raw)) {
              return;
            }
            // Past the limit the keystroke is ignored, so a slipped extra
            // digit can't be logged (the server would refuse it later).
            if (raw !== "" && raw !== "." && Number(raw) > max) {
              return;
            }
            setTyped(raw);
            if (raw === "" || raw === ".") {
              onChange(null);
              return;
            }
            const parsed = Number(raw);
            if (Number.isFinite(parsed)) {
              onChange(parsed);
            }
          }}
        />
        <button
          type="button"
          className={styles.step}
          aria-label={`Increase ${label}`}
          disabled={disabled}
          onClick={() => nudge(1)}
        >
          +
        </button>
      </div>
    </div>
  );
}
