import type { ReactNode } from "react";

// A page's title and the one line saying what the page is for. The title scrolls away with the
// page; the top bar above stays (D-039).
export function PageHeader({ title, line, above, actions }: { title: string; line: string; above?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-col gap-3">
      {above}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-semibold tracking-tight text-ink">{title}</h1>
          <p className="mt-1 text-sm text-text">{line}</p>
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}
