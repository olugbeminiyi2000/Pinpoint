import fs from "node:fs";
import path from "node:path";
import { buildPaths } from "../build/paths";
import { pluginFingerprint, stampWithCache } from "../cache/stamp-with-cache";
import type { FileCodeTable } from "../ids/file-code-table";
import type { SourceMap } from "../stamp/stamp-file";
import type { LoaderOptions } from "./loader-options";

type LoaderContext = {
  resourcePath: string;
  getOptions(): LoaderOptions;
  async(): (error: Error | null, code?: string, map?: SourceMap) => void;
};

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
  if (code === undefined) throw new Error(`Pinpoint: ${file} is not in the file-code table. It was made after the build started; build again.`);
  return code;
}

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
