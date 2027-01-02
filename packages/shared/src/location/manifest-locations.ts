import type { Anchor } from "../capture/anchor-schema";
import { parseOpaqueId } from "../capture/element-id";
import type { CodeLocation, Location } from "../comment/code-location-schema";
import type { Piece } from "../manifest/manifest-schemas";
import { inFolders, leadingLocation } from "./leading-location";

export type PieceLookup = (code: string) => Pick<Piece, "file" | "elements"> | null;

export function anchorFileCodes(anchor: Anchor): string[] {
  const codes = new Set<string>();
  for (const id of [anchor.pp_id, ...anchor.usage_chain]) {
    if (!id) continue;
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

export function manifestLocations(anchor: Anchor, lookup: PieceLookup, sharedFolders: readonly string[]): CodeLocation | null {
  const drawnAt = anchor.pp_id ? place(anchor.pp_id, lookup, sharedFolders) : null;
  const usedAt: Location[] = [];
  for (const id of anchor.usage_chain) {
    if (id === anchor.pp_id) continue;
    const use = place(id, lookup, sharedFolders);
    if (use) usedAt.push(use);
  }
  if (!drawnAt && usedAt.length === 0) return null;
  return { source: "manifest", drawn_at: drawnAt, used_at: usedAt, leading: leadingLocation(drawnAt, usedAt), fiber_found: anchor.fiber_found };
}
