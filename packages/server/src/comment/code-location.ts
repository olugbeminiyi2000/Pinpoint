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
