// Review builds (design.md 4.6, 10, D-018, M3 step 7). A stamped build's pages carry only opaque
// ids; its manifest, uploaded by CI, turns them back into file and line.
//
// 1. CI sends the build's list of files (`POST /api/projects/:key/builds`); the server keeps it and
//    answers the pieces it does not have yet.
// 2. CI sends each of those (`PUT /api/projects/:key/pieces/:fingerprint`), checked against its
//    fingerprint. A piece is stored once, whichever builds and projects list it.
// 3. When a build has every piece, comments already made on it that were waiting get their places.
//    A comment made later gets them when it arrives (code-location.ts).
//
// Both need `report`, the CI role's one permission (11.1, 11.6).
import crypto from "node:crypto";
import { anchorFileCodes, buildUploadSchema, manifestLocations, pieceSchema, sha256Schema, type BuildAnswer, type PieceAnswer } from "@pinpointjs/shared";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { ProjectFrom, Router } from "../access/guard";
import type { ProjectRecord, Store } from "../store/store";
import { describeIssue, refuse } from "./api-error";
import type { Env } from "./app-env";

// A build's list is about 100 bytes a file: 16 MB holds well over 100,000 files (A6 in 6).
const LIST_LIMIT = 16 * 1024 * 1024;
// One file's piece: the real app's largest is far under this.
const PIECE_LIMIT = 2 * 1024 * 1024;

export type BuildDeps = {
  route: Router<Env>;
  store: Store;
  byKey: { project: ProjectFrom<Env>; missing: (c: Context<Env>) => Response };
};

// Gives the waiting comments of a commit their places, now that its build is complete; answers
// how many were placed.
export async function placeWaiting(store: Store, project: ProjectRecord, commit: string): Promise<number> {
  let placed = 0;
  for (const waiting of await store.waitingComments(project.id, commit)) {
    const pieces = await store.buildPieces(project.id, commit, anchorFileCodes(waiting.anchor));
    const location = manifestLocations(waiting.anchor, (code) => pieces.get(code) ?? null, project.shared_folders);
    if (!location) continue;
    await store.placeComment(waiting.id, location);
    placed += 1;
  }
  return placed;
}

export function buildRoutes({ route, store, byKey }: BuildDeps): void {
  route.post(
    "/api/projects/:key/builds",
    { ...byKey, needs: "report" },
    bodyLimit({ maxSize: LIST_LIMIT, onError: (c) => refuse(c, 413, "too_large", "The build's list is larger than the server takes.") }),
    async (c) => {
      const project = c.get("project");
      let body: unknown;
      try {
        body = await c.req.json();
      } catch {
        body = undefined;
      }
      const parsed = buildUploadSchema.safeParse(body);
      if (!parsed.success) return refuse(c, 400, "invalid", `The build was not saved. ${describeIssue(parsed.error)}.`);
      const list = parsed.data;
      if (list.project !== project.key) {
        return refuse(c, 400, "wrong_project", `The build was not saved. Its manifest is for the project ${list.project}, not ${project.key}.`);
      }
      const files = Object.entries(list.files).map(([code, f]) => ({ code, file: f.file, piece: f.piece }));
      const missing = await store.saveBuild(project.id, { commit: list.commit, changed: list.changed, builtAt: list.created_at, files });
      // Every piece already stored (an unchanged rebuild): the build is complete now.
      if (missing.length === 0) await placeWaiting(store, project, list.commit);
      const answer: BuildAnswer = { commit: list.commit, files: files.length, missing };
      return c.json(answer);
    },
  );

  route.put(
    "/api/projects/:key/pieces/:fingerprint",
    { ...byKey, needs: "report" },
    bodyLimit({ maxSize: PIECE_LIMIT, onError: (c) => refuse(c, 413, "too_large", "The piece is larger than the server takes.") }),
    async (c) => {
      const project = c.get("project");
      const fingerprint = c.req.param("fingerprint") ?? "";
      if (!sha256Schema.safeParse(fingerprint).success) return refuse(c, 400, "invalid", "The piece was not saved. Its fingerprint must be 64 hex characters.");
      // Only pieces a build of this project lists, so the store holds nothing nobody asked for.
      if (!(await store.pieceListed(project.id, fingerprint))) {
        return refuse(c, 404, "not_listed", "The piece was not saved. No build of this project lists it: send the build's list first.");
      }
      // The fingerprint is of the piece's exact text, so it is checked on the bytes as sent.
      const text = await c.req.text();
      if (crypto.createHash("sha256").update(text).digest("hex") !== fingerprint) {
        return refuse(c, 400, "wrong_fingerprint", "The piece was not saved. Its text does not match its fingerprint.");
      }
      let data: unknown;
      try {
        data = JSON.parse(text);
      } catch {
        data = undefined;
      }
      const parsed = pieceSchema.safeParse(data);
      if (!parsed.success) return refuse(c, 400, "invalid", `The piece was not saved. ${describeIssue(parsed.error)}.`);
      const stored = await store.savePiece(fingerprint, parsed.data);
      let placed = 0;
      if (stored) for (const commit of await store.buildsCompletedBy(project.id, fingerprint)) placed += await placeWaiting(store, project, commit);
      const answer: PieceAnswer = { fingerprint, stored, placed };
      return c.json(answer);
    },
  );
}
