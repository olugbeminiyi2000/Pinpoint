import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { buildManifestSchema, pieceSchema, type BuildManifest, type Piece } from "@pinpointjs/shared";
import type { BuildPaths } from "../build/paths";
import { stampWithCache } from "../cache/stamp-with-cache";
import { writeFileAtomic } from "../fs/write-atomic";
import type { FileCodeTable } from "../ids/file-code-table";
import type { SavedSettings } from "../next/with-pinpoint";
import { checkOutput } from "./check-output";

// The join after the build (design.md 4.6, D-042). It makes each source file's piece, stores
// each piece once under its fingerprint, and writes the build's manifest, which points at them.
// Then it reads every id in the built app and requires each one to lead to a stamped tag.
//
// The pieces are made here and not by the loader, because Turbopack keeps the loader's output
// and reuses it on a later build without running the loader. Each file is stamped through the
// stamping cache with the loader's own inputs, so this is one lookup per file the loader stamped.

export class JoinError extends Error {
  override name = "JoinError";
}

export type JoinResult = {
  manifest: BuildManifest;
  files: number;
  ids: number;
  idsInBuild: number;
  noRoot: { file: string; component: string }[];
};

export function fingerprint(text: string): string {
  return crypto.createHash("sha256").update(text).digest("hex");
}

export type JoinInputs = {
  paths: BuildPaths;
  settings: SavedSettings;
  table: FileCodeTable;
  commit: { commit: string | null; changed: boolean };
  plugin: string; // the plugin's fingerprint, the same the loader used
  now?: Date;
};

// The server and agents read what the join writes through the shared schemas, so the join checks
// against them first: a shape that drifted stops the build here, not a comment weeks later.
function mustMatch(schema: { safeParse(value: unknown): { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } } }, value: unknown, what: string): void {
  const result = schema.safeParse(value);
  if (result.success) return;
  const issue = result.error!.issues[0]!;
  throw new JoinError(`Pinpoint: ${what} does not have the shared shape (${issue.path.join(".") || "top"}: ${issue.message}).`);
}

export async function joinBuild({ paths, settings, table, commit, plugin, now = new Date() }: JoinInputs): Promise<JoinResult> {
  const cache = { cacheDir: paths.cache, plugin, sourceFolders: settings.sourceFolders, sharedFolders: settings.sharedFolders };
  const files: BuildManifest["files"] = {};
  const pieces = new Map<string, Piece>(); // by file code
  const noRoot: JoinResult["noRoot"] = [];
  let ids = 0;
  for (const [file, code] of Object.entries(table)) {
    let source: string;
    try {
      source = fs.readFileSync(path.join(paths.root, file), "utf8");
    } catch {
      throw new JoinError(`Pinpoint: ${file} was removed during the build; build again.`);
    }
    const { piece } = await stampWithCache(source, { file, mode: "build", code }, cache);
    if (!piece) throw new JoinError(`Pinpoint: stamping ${file} gave no piece.`);
    ids += piece.elements.length;
    for (const component of piece.noRoot) noRoot.push({ file, component });
    // A file with no stamped tag adds nothing an id could point at.
    if (piece.elements.length === 0) continue;
    mustMatch(pieceSchema, piece, `the piece of ${file}`);
    const text = JSON.stringify(piece);
    const print = fingerprint(text);
    const stored = path.join(paths.store, `${print}.json`);
    writeFileAtomic(stored, text, { keepExisting: true }); // named by fingerprint: a copy there is the same
    files[code] = { file, piece: print };
    pieces.set(code, piece);
  }
  const manifest: BuildManifest = {
    project: settings.project,
    commit: commit.commit,
    changed: commit.changed,
    created_at: now.toISOString(),
    shared_folders: settings.sharedFolders,
    files,
  };
  const output = checkOutput(path.join(paths.root, settings.distDir), pieces);
  if (output.unknown.length > 0) {
    const [first] = output.unknown;
    throw new JoinError(
      `Pinpoint: the built app holds ${output.unknown.length} ids the manifest does not know, such as ${first!.id} in ${first!.file}. ` +
        `Part of the build was stamped differently; delete ${path.join(settings.distDir, "cache")} and build again.`,
    );
  }
  // Tags were stamped, yet none reached the built app: the loader rule matched no file.
  if (ids > 0 && output.found === 0) {
    throw new JoinError("Pinpoint: no stamped id reached the built app. The loader rule matched no file.");
  }
  mustMatch(buildManifestSchema, manifest, "the manifest");
  writeFileAtomic(paths.manifest, JSON.stringify(manifest, null, 2));
  return { manifest, files: Object.keys(files).length, ids, idsInBuild: output.found, noRoot };
}
