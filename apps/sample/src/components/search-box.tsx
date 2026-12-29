"use client";

import { Search } from "lucide-react";

// A search box says in full what it looks through; the placeholder is also its hint (D-039).
export function SearchBox({ value, onChange, searches }: { value: string; onChange: (value: string) => void; searches: string }) {
  return (
    <label className="relative block w-full sm:w-80">
      <span className="sr-only">Search</span>
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" />
      <input type="search" className="field pl-9" placeholder={searches} title={searches} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
