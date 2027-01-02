import { useEffect, useRef } from "react";

export const FRESHEN_EVERY = 30_000;
export const THREAD_EVERY = 10_000;
const NOT_TWICE_WITHIN = 1_000;

export function useFreshen(again: () => void, on = true, every = FRESHEN_EVERY): void {
  const latest = useRef(again);
  useEffect(() => {
    latest.current = again;
  });

  useEffect(() => {
    if (!on) return;
    let last = 0;
    const run = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - last < NOT_TWICE_WITHIN) return;
      last = now;
      latest.current();
    };
    window.addEventListener("focus", run);
    document.addEventListener("visibilitychange", run);
    const timer = setInterval(run, every);
    return () => {
      window.removeEventListener("focus", run);
      document.removeEventListener("visibilitychange", run);
      clearInterval(timer);
    };
  }, [on, every]);
}
