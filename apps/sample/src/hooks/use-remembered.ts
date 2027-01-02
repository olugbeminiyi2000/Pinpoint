"use client";

import { useCallback, useEffect, useState } from "react";

function useRememberedText(key: string, fallback: string): [string, (value: string) => void] {
  const [value, setValue] = useState(fallback);
  useEffect(() => {
    const kept = new URLSearchParams(window.location.search).get(key);
    if (kept !== null) setValue(kept);
  }, [key]);
  const set = useCallback((next: string) => {
    setValue(next);
    const url = new URL(window.location.href);
    if (next === fallback) url.searchParams.delete(key); else url.searchParams.set(key, next);
    window.history.replaceState(window.history.state, "", url);
  }, [key, fallback]);
  return [value, set];
}

export function useRemembered(key: string, fallback: string) {
  return useRememberedText(key, fallback);
}

export function useRememberedNumber(key: string, fallback: number): [number, (value: number) => void] {
  const [text, setText] = useRememberedText(key, String(fallback));
  const number = Number(text);
  return [Number.isFinite(number) && number > 0 ? number : fallback, (next) => setText(String(next))];
}
