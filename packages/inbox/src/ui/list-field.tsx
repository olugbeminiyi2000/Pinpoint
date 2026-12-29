// A labelled list of short entries, added one at a time with their own box and removed with a
// cross (D-103). What is wrong with the entry being typed shows under the box.
import { Plus, X } from "lucide-react";
import { forwardRef, useId, type ReactNode } from "react";
import type { ListState } from "../lib/use-list";
import { Button } from "./button";
import { Hint } from "./hint";
import "./list-field.css";

type Props = { list: ListState; label: string; hint?: ReactNode; placeholder: string; max: number; error?: string | null; addLabel: string };

export const ListField = forwardRef<HTMLInputElement, Props>(function ListField({ list, label, hint, placeholder, max, error, addLabel }, ref) {
  const id = useId();
  const full = list.items.length >= max;
  const wrong = list.error ?? error;
  const note = wrong ?? (full ? `That is the most a project takes: ${max}.` : hint);
  return (
    <div className={["field", "list-field", wrong ? "field-wrong" : ""].filter(Boolean).join(" ")}>
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {list.items.length > 0 ? (
        <ul className="list-items" aria-label={label}>
          {list.items.map((item) => (
            <li key={item} className="list-item">
              <span className="mono list-item-text">{item}</span>
              <Hint text={`Remove ${item}`}>
                <button type="button" className="list-remove" aria-label={`Remove ${item}`} onClick={() => list.remove(item)}>
                  <X size={14} aria-hidden="true" />
                </button>
              </Hint>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="list-add">
        <input
          ref={ref}
          id={id}
          className="field-input"
          value={list.draft}
          placeholder={placeholder}
          disabled={full}
          spellCheck={false}
          autoCapitalize="off"
          aria-invalid={wrong ? true : undefined}
          aria-describedby={note ? `${id}-note` : undefined}
          onChange={(event) => list.setDraft(event.target.value)}
          onBlur={list.leave}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            list.add();
          }}
        />
        <Button icon={<Plus size={16} aria-hidden="true" />} onClick={() => list.add()} disabled={full} aria-label={addLabel}>
          Add
        </Button>
      </div>
      {note ? (
        <p id={`${id}-note`} className={wrong ? "field-error" : "field-hint"} role={wrong ? "alert" : undefined}>
          {note}
        </p>
      ) : null}
    </div>
  );
});
