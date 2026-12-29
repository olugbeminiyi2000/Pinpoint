// `pinpoint upload-build`: sends a review build's manifest to the server (design.md 4.6, D-018,
// M3 step 7), from the app's folder after `pinpoint-build next build`. CI runs it with a CI key
// (PINPOINT_KEY); on a local server it needs none.
//
// The list goes first; the server answers the pieces it does not have yet, and only those are
// sent, usually a few dozen per build. Each piece is sent as the exact text in the store, so its
// fingerprint still matches.
import fs from "node:fs";
import path from "node:path";
import { buildUploadSchema, type BuildAnswer } from "@pinpointjs/shared";
import { PinpointError, type ApiClient } from "./api-client";

export const BUILD_FOLDER = path.join(".pinpoint", "build");

export type UploadResult = { commit: string; changed: boolean; project: string; answer: BuildAnswer; placed: number };

export async function uploadBuild(codeDir: string, client: ApiClient): Promise<UploadResult> {
  const folder = path.join(codeDir, BUILD_FOLDER);
  const manifestFile = path.join(folder, "manifest.json");
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
  } catch {
    throw new PinpointError(`There is no review build in ${folder.replace(/\\/g, "/")}. Build the app with "pinpoint-build next build" first, then upload it.`);
  }
  const parsed = buildUploadSchema.safeParse(raw);
  if (!parsed.success) {
    const noCommit = raw !== null && typeof raw === "object" && (raw as { commit?: unknown }).commit === null;
    throw new PinpointError(
      noCommit
        ? "This build has no commit: it was made in a folder that is not in git, or before the first commit. Comments find their build by its commit, so commit, build again, then upload."
        : `The build's manifest is not in the shape this version of Pinpoint expects. Build the app again with this version.`,
    );
  }
  const list = parsed.data;
  const answer = await client.sendBuild(list.project, list);
  let placed = 0;
  for (const fingerprint of answer.missing) {
    let text: string;
    try {
      text = fs.readFileSync(path.join(folder, "store", `${fingerprint}.json`), "utf8");
    } catch {
      throw new PinpointError(`A piece of this build is missing from ${BUILD_FOLDER.replace(/\\/g, "/")}/store (${fingerprint.slice(0, 12)}...). Build the app again, then upload.`);
    }
    placed += (await client.sendPiece(list.project, fingerprint, text)).placed;
  }
  return { commit: list.commit, changed: list.changed, project: list.project, answer, placed };
}
