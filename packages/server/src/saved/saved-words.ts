import type { CommentKind, Location } from "@pinpointjs/shared";

export const KIND_NAMES: Record<CommentKind, string> = { change: "Change", bug: "Bug", question: "Question", note: "Note" };

export const placeText = (place: Pick<Location, "file" | "line" | "col">) => `${place.file}:${place.line}:${place.col}`;

export function when(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return `${date}, ${d.toLocaleTimeString("en-GB", { hour12: false })}`;
}
