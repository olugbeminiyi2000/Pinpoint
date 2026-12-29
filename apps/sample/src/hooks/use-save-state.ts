"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "saved" } | { kind: "failed"; message: string };

// "Saving", then "Saved" for a moment; a failure says why and stays (D-039).
export function useSaveState() {
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const run = useCallback(async (save: () => Promise<void>) => {
    if (timer.current) clearTimeout(timer.current);
    setState({ kind: "saving" });
    try {
      await save();
      setState({ kind: "saved" });
      timer.current = setTimeout(() => setState({ kind: "idle" }), 2500);
    } catch (error) {
      setState({ kind: "failed", message: error instanceof Error ? error.message : "Could not save. Try again." });
    }
  }, []);
  return { state, run };
}
