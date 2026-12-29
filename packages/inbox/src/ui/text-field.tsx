// A labelled text box with its hint below, replaced by what is wrong once there is something.
// The label, hint and error are tied to the box, so a screen reader says all three.
import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from "react";
import "./text-field.css";

export type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "size"> & {
  label: string;
  hint?: ReactNode;
  error?: string | null | undefined;
  end?: ReactNode; // a button inside the box, at its end (the password's show and hide)
};

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField({ label, hint, error, end, id, className, ...rest }, ref) {
  const made = useId();
  const inputId = id ?? made;
  const noteId = `${inputId}-note`;
  const note = error ?? hint;
  return (
    <div className={["field", error ? "field-wrong" : "", className ?? ""].filter(Boolean).join(" ")}>
      <label className="field-label" htmlFor={inputId}>
        {label}
      </label>
      <div className="field-box">
        <input {...rest} ref={ref} id={inputId} className="field-input" aria-invalid={error ? true : undefined} aria-describedby={note ? noteId : undefined} />
        {end ? <span className="field-end">{end}</span> : null}
      </div>
      {note ? (
        <p id={noteId} className={error ? "field-error" : "field-hint"} role={error ? "alert" : undefined}>
          {note}
        </p>
      ) : null}
    </div>
  );
});
