"use client";

import { useRememberedNumber } from "./use-remembered";

export interface Paging {
  page: number;
  pages: number;
  size: number;
  sizes: number[];
  total: number;
  first: number;
  last: number;
  setPage: (page: number) => void;
  setSize: (size: number) => void;
  slice: <T>(rows: T[]) => T[];
}

// Paging for a list held whole in the browser. The page and its size live in the address, so a
// list comes back as it was left (D-039). Changing the size goes back to the first page.
export function usePaging(total: number, firstSize: number, key: string, sizes = [10, 25, 50, 100]): Paging {
  const [size, setSizeRaw] = useRememberedNumber(`${key}_rows`, firstSize);
  const [pageRaw, setPage] = useRememberedNumber(`${key}_page`, 1);
  const pages = Math.max(1, Math.ceil(total / size));
  const page = Math.min(Math.max(1, pageRaw), pages);
  const first = total === 0 ? 0 : (page - 1) * size + 1;
  const last = Math.min(total, page * size);
  return {
    page, pages, size, sizes, total, first, last, setPage,
    setSize: (next) => { setSizeRaw(next); setPage(1); },
    slice: (rows) => rows.slice((page - 1) * size, page * size),
  };
}
