// The code location of an element picked on a stamped build (design.md 4.6): each id is a file
// code and a position, looked up in the build's list of files and that file's piece. The server
// does this when the comment arrives, so a brief never needs the manifest again (design.md 10).
import type { Anchor } from "../capture/anchor-schema";
import { parseOpaqueId } from "../capture/element-id";
import type { CodeLocation, Location } from "../comment/code-location-schema";
import type { Piece } from "../manifest/manifest-schemas";
import { inFolders, leadingLocation } from "./leading-location";

// The build's piece for a file code, or null when the build does not list it (or its piece has
// not been uploaded yet).
export type PieceLookup = (code: string) => Pick<Piece, "file" | "elements"> | null;

// Every file code the anchor's ids name, so the caller can fetch just those pieces.
export function anchorFileCodes(anchor: Anchor): string[] {
  const codes = new Set<string>();
  for (const id of [anchor.pp_id, ...anchor.usage_chain]) {
    const parsed = parseOpaqueId(id);
    if (parsed) codes.add(parsed.code);
  }
  return [...codes];
}

function place(id: string, lookup: PieceLookup, sharedFolders: readonly string[]): Location | null {
  const parsed = parseOpaqueId(id);
  if (!parsed) return null;
  const piece = lookup(parsed.code);
  const element = piece?.elements[parsed.position];
  if (!piece || !element) return null;
  return { id, file: piece.file, line: element.line, col: element.col, tag: element.tag, component: element.component, shared: inFolders(piece.file, sharedFolders) };
}

// Null when none of the ids leads to a place (not a stamped build, or its manifest is missing),
// so the caller says the places are not known yet.
export function manifestLocations(anchor: Anchor, lookup: PieceLookup, sharedFolders: readonly string[]): CodeLocation | null {
  const drawnAt = place(anchor.pp_id, lookup, sharedFolders);
  const usedAt: Location[] = [];
  for (const id of anchor.usage_chain) {
    // A library's element carries the id of its own use, which the chain also holds (D-049).
    if (id === anchor.pp_id) continue;
    const use = place(id, lookup, sharedFolders);
    if (use) usedAt.push(use);
  }
  if (!drawnAt && usedAt.length === 0) return null;
  return { source: "manifest", drawn_at: drawnAt, used_at: usedAt, leading: leadingLocation(drawnAt, usedAt), fiber_found: anchor.fiber_found };
}
