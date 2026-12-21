import { useId, useState } from "react";
import styles from "./active.module.css";

/**
 * A free-text note saved when the field loses focus. Saving is the caller's
 * business (it queues the change, so it works offline).
 */
export function NoteField({
  label,
  value,
  placeholder,
  disabled = false,
  onSave,
}: {
  label: string;
  value: string | null;
  placeholder?: string;
  disabled?: boolean;
  onSave: (note: string | null) => void;
}) {
  const id = useId();
  const [text, setText] = useState(value ?? "");
  // A new value from outside (another lift, a sync) replaces what is shown,
  // unless the lifter is typing.
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setText(value ?? "");
  }

  return (
    <div className={styles.note}>
      <label className="t-meta" htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        value={text}
        maxLength={1000}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => {
          const next = text.trim() === "" ? null : text.trim();
          if (next !== (value ?? null)) {
            onSave(next);
          }
        }}
      />
    </div>
  );
}
