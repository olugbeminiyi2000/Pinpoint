"use client";

import type { Paging } from "@/hooks/use-paging";
import { PageArrows } from "./page-arrows";

// The foot of a paged list (D-039). It stays at the foot of the screen while the list scrolls,
// and draws nothing when the list fits on its smallest page.
export function Pager({ paging }: { paging: Paging }) {
  const { page, pages, size, sizes, total, first, last, setPage, setSize } = paging;
  if (total <= Math.min(...sizes)) return null;
  return (
    <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface px-4 py-2 text-sm text-text">
      <p><span className="hidden sm:inline">Showing </span>{first} to {last} of {total}</p>
      <div className="flex items-center gap-3 sm:gap-4">
        <label className="flex items-center gap-2">
          <span className="hidden sm:inline">Rows per page</span>
          <select aria-label="Rows per page" className="field w-auto" value={size} onChange={(e) => setSize(Number(e.target.value))}>
            {sizes.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <p>Page {page} of {pages}</p>
        <PageArrows page={page} pages={pages} onPage={setPage} />
      </div>
    </div>
  );
}
