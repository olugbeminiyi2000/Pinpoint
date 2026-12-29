// Keeps a page up to date with changes made somewhere else: by another person, or in another window.
// It reads again when the person comes back to the window, and every half minute while they look at
// it. A hidden page is never read, and a return that fires both events reads only once.
import { useEffect, useRef } from "react";

export const FRESHEN_EVERY = 30_000;
// An open conversation is read more often, so a reply from someone else shows soon (D-181).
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
