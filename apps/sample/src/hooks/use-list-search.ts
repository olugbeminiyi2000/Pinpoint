"use client";

import { useDeferredValue, useMemo } from "react";

export function useListSearch<T>(rows: T[], textOf: (row: T) => string, query: string): T[] {
  const lines = useMemo(() => rows.map((row) => textOf(row).toLowerCase()), [rows, textOf]);
  const deferred = useDeferredValue(query);
  return useMemo(() => {
    const words = deferred.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return rows;
    return rows.filter((_, i) => words.every((word) => lines[i]!.includes(word)));
  }, [rows, lines, deferred]);
}
