import { Check, LoaderCircle } from "lucide-react";
import type { SaveState } from "@/hooks/use-save-state";

// Saving is said beside the button that was used, never on a line of its own (D-039).
export function SaveMark({ state }: { state: SaveState }) {
  if (state.kind === "saving") return <span role="status" className="inline-flex items-center gap-1 text-xs font-medium text-brand"><LoaderCircle aria-hidden className="size-3.5 animate-spin" />Saving</span>;
  if (state.kind === "saved") return <span role="status" className="inline-flex items-center gap-1 text-xs font-medium text-brand"><Check aria-hidden className="size-3.5" />Saved</span>;
  if (state.kind === "failed") return <span role="alert" className="text-xs font-medium text-bad">{state.message}</span>;
  return null;
}
