import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Stamped } from "../../stamp/stamp-file";
import { cacheKey, type CacheInputs } from "../cache-key";
import { entryPath, pruneCache, readCache, writeCache } from "../stamp-cache";

const inputs: CacheInputs = {
  plugin: "p1",
  babel: "7.29.0",
  mode: "build",
  sourceFolders: ["src"],
  sharedFolders: ["src/components"],
  code: "abcdefgh",
  file: "src/a.tsx",
  text: "<div />",
  inputMap: "",
};

describe("the cache key", () => {
  // The only way the cache can give a wrong answer is an input left out of the key (D-017).
  const changes: { [K in keyof CacheInputs]: CacheInputs[K] } = {
    plugin: "p2",
    babel: "7.30.0",
    mode: "dev",
    sourceFolders: ["src", "app"],
    sharedFolders: [],
    code: "abcdefgj",
    file: "src/b.tsx",
    text: "<span />",
    inputMap: "{}",
  };
  for (const name of Object.keys(changes) as (keyof CacheInputs)[]) {
    it(`changes when only ${name} changes`, () => {
      expect(cacheKey({ ...inputs, [name]: changes[name] })).not.toBe(cacheKey(inputs));
    });
  }

  it("cannot be fooled by moving text from one input to the next", () => {
    expect(cacheKey({ ...inputs, file: "src/a.tsx", text: "x" })).not.toBe(cacheKey({ ...inputs, file: "src/a.tsxx", text: "" }));
  });
});

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "pp-cache-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const value: Stamped = { code: "<div data-pp=\"x\" />", map: { version: 3 }, piece: null };

describe("the stamping cache", () => {
  it("gives back what was put in", () => {
    writeCache(dir, "k".repeat(64), value);
    expect(readCache(dir, "k".repeat(64))).toEqual(value);
    expect(readCache(dir, "m".repeat(64))).toBeNull();
  });

  it("deletes a damaged entry and reports a miss", () => {
    const key = "d".repeat(64);
    writeCache(dir, key, value);
    const file = entryPath(dir, key);
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("data-pp", "data-qq"));
    expect(readCache(dir, key)).toBeNull();
    expect(fs.existsSync(file)).toBe(false);
  });

  it("deletes an entry that is not whole JSON", () => {
    const key = "e".repeat(64);
    writeCache(dir, key, value);
    fs.writeFileSync(entryPath(dir, key), "{\"body\":");
    expect(readCache(dir, key)).toBeNull();
  });

  it("removes the least recently used entries first, down to the limit", () => {
    const keys = ["a", "b", "c"].map((k) => k.repeat(64));
    keys.forEach((key, i) => {
      writeCache(dir, key, value);
      const t = new Date(Date.UTC(2026, 0, 1 + i));
      fs.utimesSync(entryPath(dir, key), t, t);
    });
    readCache(dir, keys[0]!); // a hit makes "a" the most recent
    const size = fs.statSync(entryPath(dir, keys[0]!)).size;
    expect(pruneCache(dir, size * 2)).toBe(1);
    expect(fs.existsSync(entryPath(dir, keys[1]!))).toBe(false);
    expect(readCache(dir, keys[0]!)).toEqual(value);
    expect(readCache(dir, keys[2]!)).toEqual(value);
  });

  it("removes temporary files left by a stopped write", () => {
    writeCache(dir, "f".repeat(64), value);
    const temp = path.join(path.dirname(entryPath(dir, "f".repeat(64))), ".x.json.1.ab.tmp");
    fs.writeFileSync(temp, "{");
    pruneCache(dir);
    expect(fs.existsSync(temp)).toBe(false);
  });
});
