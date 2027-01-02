import type { Anchor } from "../capture/anchor-schema";
import { parseReadableId } from "../capture/element-id";
import type { CodeLocation, Location } from "../comment/code-location-schema";
import { inFolders, leadingLocation } from "./leading-location";

function place(id: string, tag: string | null, sharedFolders: readonly string[]): Location | null {
  const parsed = parseReadableId(id);
  if (!parsed) return null;
  return { id, ...parsed, tag, component: null, shared: inFolders(parsed.file, sharedFolders) };
}

export function readableLocations(anchor: Anchor, tag: string, sharedFolders: readonly string[]): CodeLocation | null {
  const drawnAt = anchor.pp_id ? place(anchor.pp_id, tag, sharedFolders) : null;
  if (!drawnAt) return null;
  const usedAt: Location[] = [];
  for (const id of anchor.usage_chain) {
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
