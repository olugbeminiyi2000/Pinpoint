import crypto from "node:crypto";
import fs from "node:fs";
import { version as babelVersion } from "@babel/core";
import { stampFile, type SourceMap, type Stamped } from "../stamp/stamp-file";
import type { StampOptions } from "../stamp/plugin";
import { cacheKey } from "./cache-key";
import { readCache, writeCache } from "./stamp-cache";

// Stamps one file through the stamping cache (design.md 4.6, D-017). Used by the loader during
// the build and by the join after it, with the same inputs, so the join finds what the loader
// stored and both get the same piece.

export type CacheSettings = {
  cacheDir: string;
  plugin: string; // pluginFingerprint() of the bundled loader
  sourceFolders: readonly string[];
  sharedFolders: readonly string[];
};

const prints = new Map<string, string>();

// The plugin's fingerprint: SHA-256 of the bundled loader file. Any change to the plugin
// changes it, so neither cache can serve output from an older plugin (D-042).
export function pluginFingerprint(loaderFile: string): string {
  let print = prints.get(loaderFile);
  if (!print) {
    print = crypto.createHash("sha256").update(fs.readFileSync(loaderFile)).digest("hex");
    prints.set(loaderFile, print);
  }
  return print;
}

export async function stampWithCache(source: string, options: StampOptions, settings: CacheSettings, inputMap?: SourceMap | null): Promise<Stamped> {
  const key = cacheKey({
    plugin: settings.plugin,
    babel: babelVersion,
    mode: options.mode,
    sourceFolders: settings.sourceFolders,
    sharedFolders: settings.sharedFolders,
    code: options.code,
    file: options.file,
    text: source,
    inputMap: inputMap ? JSON.stringify(inputMap) : "",
  });
  const found = readCache(settings.cacheDir, key);
  if (found) return found;
  const stamped = await stampFile(source, options, inputMap);
  writeCache(settings.cacheDir, key, stamped);
  return stamped;
}
