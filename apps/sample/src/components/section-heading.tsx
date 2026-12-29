import type { ReactNode } from "react";

// A section's name sits outside its card (D-039), closer to its own card than to the section above.
export function SectionHeading({ title, caption, children }: { title: string; caption?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-xl font-semibold text-ink">{title}</h2>
        {caption ? <p className="text-sm text-text">{caption}</p> : null}
      </div>
      {children}
    </div>
  );
}
