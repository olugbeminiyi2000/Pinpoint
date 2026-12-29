"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

// Moving to the page before or after: two arrow buttons, each named by its hint (D-039).
export function PageArrows({ page, pages, onPage }: { page: number; pages: number; onPage: (page: number) => void }) {
  return (
    <div className="flex items-center gap-1">
      <button type="button" className="icon-button" title="Previous page" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        <ChevronLeft aria-hidden className="size-4" />
      </button>
      <button type="button" className="icon-button" title="Next page" aria-label="Next page" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        <ChevronRight aria-hidden className="size-4" />
      </button>
    </div>
  );
}
