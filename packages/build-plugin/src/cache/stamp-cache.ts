import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { TEMP_SUFFIX, writeFileAtomic } from "../fs/write-atomic";
import type { Stamped } from "../stamp/stamp-file";

export const DEFAULT_CACHE_LIMIT = 256 * 1024 * 1024;
const ENTRY_SUFFIX = ".json";

type Entry = { body: string; sha: string };

function shaOf(text: string): string {
  return crypto.createHash("sha256").update(text).digest("hex");
}

export function entryPath(dir: string, key: string): string {
  return path.join(dir, key.slice(0, 2), key + ENTRY_SUFFIX);
}

export function readCache(dir: string, key: string): Stamped | null {
  const file = entryPath(dir, key);
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
  try {
    const entry = JSON.parse(text) as Entry;
    if (typeof entry.body !== "string" || shaOf(entry.body) !== entry.sha) throw new Error("damaged");
    const now = new Date();
    try {
      fs.utimesSync(file, now, now);
    } catch {
    }
    return JSON.parse(entry.body) as Stamped;
  } catch {
    fs.rmSync(file, { force: true });
    return null;
  }
}

export function writeCache(dir: string, key: string, value: Stamped): void {
  const body = JSON.stringify(value);
  const entry: Entry = { body, sha: shaOf(body) };
  writeFileAtomic(entryPath(dir, key), JSON.stringify(entry), { keepExisting: true });
}

export function pruneCache(dir: string, limit = DEFAULT_CACHE_LIMIT): number {
  if (!fs.existsSync(dir)) return 0;
  const entries: { file: string; size: number; used: number }[] = [];
  let removed = 0;
  for (const sub of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!sub.isDirectory()) continue;
    for (const name of fs.readdirSync(path.join(dir, sub.name))) {
      const file = path.join(dir, sub.name, name);
      let stat: fs.Stats;
      try {
        stat = fs.statSync(file);
      } catch {
        continue;
      }
      if (name.endsWith(TEMP_SUFFIX)) {
        fs.rmSync(file, { force: true });
        removed++;
      } else if (name.endsWith(ENTRY_SUFFIX)) {
        entries.push({ file, size: stat.size, used: stat.mtimeMs });
      }
    }
  }
  let total = entries.reduce((sum, e) => sum + e.size, 0);
  entries.sort((a, b) => a.used - b.used);
  for (const e of entries) {
    if (total <= limit) break;
    fs.rmSync(e.file, { force: true });
    total -= e.size;
    removed++;
  }
  return removed;
}
