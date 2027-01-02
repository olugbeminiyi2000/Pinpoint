import crypto from "node:crypto";
import fs from "node:fs";
import { version as babelVersion } from "@babel/core";
import { stampFile, type SourceMap, type Stamped } from "../stamp/stamp-file";
import type { StampOptions } from "../stamp/plugin";
import { cacheKey } from "./cache-key";
import { readCache, writeCache } from "./stamp-cache";

export type CacheSettings = {
  cacheDir: string;
  plugin: string;
  sourceFolders: readonly string[];
  sharedFolders: readonly string[];
};

const prints = new Map<string, string>();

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
