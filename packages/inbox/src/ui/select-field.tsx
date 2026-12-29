// A labelled choice from a short list, the browser's own select so it works the same with a
// keyboard, a screen reader and a phone, drawn like a text box with its arrow inside it.
import { ChevronDown } from "lucide-react";
import { useId, type ReactNode, type SelectHTMLAttributes } from "react";
import "./select-field.css";

type Choice = { value: string; label: string; disabled?: boolean };

export function SelectField({ label, hint, choices, className, id, hideLabel = false, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: ReactNode; choices: Choice[]; hideLabel?: boolean }) {
  const made = useId();
  const selectId = id ?? made;
  return (
    <div className={["field", className ?? ""].filter(Boolean).join(" ")}>
      <label className={hideLabel ? "visually-hidden" : "field-label"} htmlFor={selectId}>
        {label}
      </label>
      <span className="select-box">
        <select {...rest} id={selectId} className="select-input" aria-describedby={hint ? `${selectId}-hint` : undefined}>
          {choices.map((choice) => (
            <option key={choice.value} value={choice.value} disabled={choice.disabled}>
              {choice.label}
            </option>
          ))}
        </select>
        <ChevronDown size={16} aria-hidden="true" className="select-arrow" />
      </span>
      {hint ? (
        <p id={`${selectId}-hint`} className="field-hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
