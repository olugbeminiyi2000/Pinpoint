// The code location of an element picked in local development mode (design.md 15), where every
// id is its own place: "src/app/layout.tsx:18:4". No manifest is needed.
import type { Anchor } from "../capture/anchor-schema";
import { parseReadableId } from "../capture/element-id";
import type { CodeLocation, Location } from "../comment/code-location-schema";
import { inFolders, leadingLocation } from "./leading-location";

function place(id: string, tag: string | null, sharedFolders: readonly string[]): Location | null {
  const parsed = parseReadableId(id);
  if (!parsed) return null;
  return { id, ...parsed, tag, component: null, shared: inFolders(parsed.file, sharedFolders) };
}

// Returns null when the ids are not readable ones (a stamped build), so the caller can turn to
// the manifest instead. `tag` is the picked element's own tag, which the widget reads from the page.
export function readableLocations(anchor: Anchor, tag: string, sharedFolders: readonly string[]): CodeLocation | null {
  const drawnAt = place(anchor.pp_id, tag, sharedFolders);
  if (!drawnAt) return null;
  const usedAt: Location[] = [];
  for (const id of anchor.usage_chain) {
    // A library's element carries the id of its own use, which the chain also holds (D-049).
    if (id === anchor.pp_id) continue;
    const use = place(id, null, sharedFolders);
    if (use) usedAt.push(use);
  }
  return {
    source: "readable",
    drawn_at: drawnAt,
    used_at: usedAt,
    leading: leadingLocation(drawnAt, usedAt),
    fiber_found: anchor.fiber_found,
  };
}
