import { useCallback, useEffect, useState } from "react";
import { ApiFailure, messageOf } from "./api";

type Failure = { message: string; until: number | null; wait: number | null };

export function waitWords(seconds: number): string {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  if (seconds < 60) return plural(seconds, "second");
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${plural(minutes, "minute")} ${plural(rest, "second")}` : plural(minutes, "minute");
}

export function useFailure() {
  const [failure, setFailure] = useState<Failure | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const until = failure?.until;
    if (!until) return;
    const tick = () => {
      const at = Date.now();
      setNow(at);
      if (at >= until) setFailure(null);
    };
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [failure]);

  const show = useCallback((error: unknown) => {
    const at = Date.now();
    setNow(at);
    const wait = error instanceof ApiFailure ? error.waitSeconds : null;
    setFailure({ message: messageOf(error), until: wait ? at + wait * 1000 : null, wait });
  }, []);
  const clear = useCallback(() => setFailure(null), []);

  const left = failure?.until ? Math.max(0, Math.ceil((failure.until - now) / 1000)) : 0;
  const counting = failure?.until && failure.wait ? { shown: waitWords(left), heard: waitWords(failure.wait) } : null;
  return { message: failure?.message ?? null, counting, waiting: left > 0, show, clear };
}
