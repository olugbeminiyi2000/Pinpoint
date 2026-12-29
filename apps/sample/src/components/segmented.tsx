"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { CountBadge } from "./count-badge";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  count?: number;
  waiting?: boolean;
}

// One choice of a few (D-039): the pill slides to what is chosen, and the options never move.
// Only as wide as its options; on a narrow screen it scrolls sideways rather than squeezing them.
export function Segmented<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const buttons = useRef(new Map<T, HTMLButtonElement>());
  const [pill, setPill] = useState<{ left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const chosen = buttons.current.get(value);
    if (chosen) setPill({ left: chosen.offsetLeft, width: chosen.offsetWidth });
  }, [value, options]);

  return (
    <div role="radiogroup" aria-label={label} className="relative inline-flex w-fit max-w-full overflow-x-auto rounded-lg bg-canvas p-1">
      {pill ? (
        <span
          aria-hidden
          className="absolute top-1 bottom-1 rounded-md bg-surface shadow-sm transition-[left,width] duration-200 ease-out motion-reduce:transition-none"
          style={{ left: pill.left, width: pill.width }}
        />
      ) : null}
      {options.map((option) => (
        <button
          key={option.value}
          ref={(el) => { if (el) buttons.current.set(option.value, el); }}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          onClick={() => onChange(option.value)}
          className={`relative z-10 inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-md px-3 text-sm font-medium lg:min-h-8 ${option.value === value ? "text-ink" : "text-faint hover:text-ink"}`}
        >
          {option.label}
          {option.count !== undefined ? <CountBadge count={option.count} waiting={option.waiting ?? false} /> : null}
        </button>
      ))}
    </div>
  );
}
