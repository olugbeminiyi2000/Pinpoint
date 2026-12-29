import fs from "node:fs";
import path from "node:path";
import { buildPaths } from "../build/paths";
import { pluginFingerprint, stampWithCache } from "../cache/stamp-with-cache";
import type { FileCodeTable } from "../ids/file-code-table";
import type { SourceMap } from "../stamp/stamp-file";
import type { LoaderOptions } from "./loader-options";

// The loader Turbopack runs on every .tsx and .jsx file of the source folders (design.md 4.7).
// It stamps the file through the stamping cache and returns the stamped code. It writes no
// manifest: Turbopack may reuse its output without running it (D-042), so the join after the
// build makes the manifest from the source files instead.

type LoaderContext = {
  resourcePath: string;
  getOptions(): LoaderOptions;
  async(): (error: Error | null, code?: string, map?: SourceMap) => void;
};

// Read once per process. The table is written before Next starts and does not change.
const tables = new Map<string, FileCodeTable>();
function fileCodes(root: string): FileCodeTable {
  let table = tables.get(root);
  if (!table) {
    const file = buildPaths(root).fileCodes;
    if (!fs.existsSync(file)) throw new Error("Pinpoint: the file-code table is missing. Build with the pinpoint-build command.");
    table = JSON.parse(fs.readFileSync(file, "utf8")) as FileCodeTable;
    tables.set(root, table);
  }
  return table;
}

export function codeFor(root: string, file: string): string {
  const code = fileCodes(root)[file];
  // A file made during the build is not in the table: stop rather than risk a repeated id.
  if (code === undefined) throw new Error(`Pinpoint: ${file} is not in the file-code table. It was made after the build started; build again.`);
  return code;
}

// Async, so every failure, a missing table included, reaches Turbopack through `done` below.
export async function stampForBuild(source: string, resourcePath: string, options: LoaderOptions, loaderFile: string, inputMap?: SourceMap | null) {
  const { root, mode } = options;
  const file = path.relative(root, resourcePath).split(path.sep).join("/");
  const code = mode === "build" ? codeFor(root, file) : "";
  const settings = { cacheDir: buildPaths(root).cache, plugin: pluginFingerprint(loaderFile), sourceFolders: options.sourceFolders, sharedFolders: options.sharedFolders };
  return stampWithCache(source, { file, mode, code }, settings, inputMap);
}

export default function pinpointLoader(this: LoaderContext, source: string, inputMap?: SourceMap) {
  const done = this.async();
  stampForBuild(source, this.resourcePath, this.getOptions(), __filename, inputMap).then(
    (stamped) => done(null, stamped.code, stamped.map ?? undefined),
    (err: Error) => done(err),
  );
}
