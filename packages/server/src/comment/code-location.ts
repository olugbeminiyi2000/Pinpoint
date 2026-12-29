// Turns a picked element's ids into places in the source when the comment arrives (design.md 4.4,
// 4.5, 10), so a brief never needs the manifest again.
//
// - Readable ids, the ones local development mode stamps (design.md 15), are their own places.
// - Opaque ids, from a stamped review build, are looked up in the manifest CI uploaded for the
//   comment's commit (4.6, M3 step 7).
// - Otherwise (no commit, or that build not uploaded yet) the comment keeps its ids and says its
//   places are not known yet ("none"); the build's upload places it later (build-routes.ts).
import { anchorFileCodes, manifestLocations, readableLocations, type CodeLocation, type NewComment } from "@pinpointjs/shared";
import type { Store } from "../store/store";

export async function codeLocationOf(data: NewComment, project: { id: string; shared_folders: readonly string[] }, store: Store): Promise<CodeLocation> {
  const readable = readableLocations(data.anchor, data.tag, project.shared_folders);
  if (readable) return readable;
  if (data.commit) {
    const pieces = await store.buildPieces(project.id, data.commit, anchorFileCodes(data.anchor));
    const found = manifestLocations(data.anchor, (code) => pieces.get(code) ?? null, project.shared_folders);
    if (found) return found;
  }
  return { source: "none", drawn_at: null, used_at: [], leading: null, fiber_found: data.anchor.fiber_found };
}
