// The words the saved-comments pages use for stored values (D-057).
import type { CommentKind, Location } from "@pinpointjs/shared";

export const KIND_NAMES: Record<CommentKind, string> = { change: "Change", bug: "Bug", question: "Question", note: "Note" };

// "src/products/components/products-list.tsx:42:6"
export const placeText = (place: Pick<Location, "file" | "line" | "col">) => `${place.file}:${place.line}:${place.col}`;

// "19 Dec 2026, 14:05:09", in the server's own time zone (on this machine, the reviewer's).
export function when(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return `${date}, ${d.toLocaleTimeString("en-GB", { hour12: false })}`;
}
