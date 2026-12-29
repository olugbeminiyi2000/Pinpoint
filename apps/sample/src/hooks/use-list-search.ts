"use client";

import { useDeferredValue, useMemo } from "react";

// A search looks through every row, never only the page showing (D-039). Each row's search text
// is built once; typing is deferred so the list keeps up.
export function useListSearch<T>(rows: T[], textOf: (row: T) => string, query: string): T[] {
  const lines = useMemo(() => rows.map((row) => textOf(row).toLowerCase()), [rows, textOf]);
  const deferred = useDeferredValue(query);
  return useMemo(() => {
    const words = deferred.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return rows;
    return rows.filter((_, i) => words.every((word) => lines[i]!.includes(word)));
  }, [rows, lines, deferred]);
}
