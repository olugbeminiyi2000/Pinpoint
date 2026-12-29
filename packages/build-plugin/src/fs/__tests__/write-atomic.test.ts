import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TEMP_SUFFIX, writeFileAtomic } from "../write-atomic";
import { isWhole, sameText } from "./write-text";

const here = path.dirname(fileURLToPath(import.meta.url));
const worker = path.join(here, "write-worker.ts");

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "pp-write-"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

const tempFilesLeft = () => fs.readdirSync(dir).filter((name) => name.endsWith(TEMP_SUFFIX));

function runWriter(target: string, which: string, times: number, how: "keep" | "replace"): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--import", "tsx", worker, target, which, String(times), how], { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`writer exited ${code}: ${err}`))));
  });
}

describe("writeFileAtomic", () => {
  it("writes the whole text, makes the folder, and leaves no temporary file", () => {
    const target = path.join(dir, "a", "b.json");
    writeFileAtomic(target, sameText());
    expect(fs.readFileSync(target, "utf8")).toBe(sameText());
    expect(fs.readdirSync(path.join(dir, "a")).filter((n) => n.endsWith(TEMP_SUFFIX))).toEqual([]);
  });

  it("keeps a copy already there when asked to", () => {
    const target = path.join(dir, "entry.json");
    writeFileAtomic(target, "first");
    writeFileAtomic(target, "second", { keepExisting: true });
    expect(fs.readFileSync(target, "utf8")).toBe("first");
    writeFileAtomic(target, "second");
    expect(fs.readFileSync(target, "utf8")).toBe("second");
  });

  // Reads the target every few milliseconds while the writers run, and keeps any read that is
  // not one whole text. The failure from the stamping spike: two processes wrote one file at the
  // same moment, and a shorter write landed on a longer one, leaving a mix of both (D-015).
  async function whileReading(target: string, writers: Promise<void>[]) {
    const torn: string[] = [];
    let reads = 0;
    const reader = setInterval(() => {
      try {
        const text = fs.readFileSync(target, "utf8");
        reads++;
        if (!isWhole(text)) torn.push(text.slice(0, 40));
      } catch {
        // Windows: the file is being replaced at this moment. A reader then tries again.
      }
    }, 5);
    try {
      await Promise.all(writers);
    } finally {
      clearInterval(reader);
    }
    expect(torn, "reads that saw a mix of two writes").toEqual([]);
    expect(reads).toBeGreaterThan(0);
    expect(isWhole(fs.readFileSync(target, "utf8"))).toBe(true);
    expect(tempFilesLeft()).toEqual([]);
  }

  // A cache entry: both passes of one file, and more, write the same key at once.
  it(
    "keeps a cache entry whole while 8 processes write it at once and it is read",
    async () => {
      const target = path.join(dir, "entry.json");
      const writers = Array.from({ length: 8 }, () => runWriter(target, "same", 15, "keep"));
      await whileReading(target, writers);
    },
    120_000,
  );

  // Harder than anything Pinpoint does: every write replaces, and the texts differ in content
  // and length.
  it(
    "keeps the file whole while 4 processes replace it with different texts and it is read",
    async () => {
      const target = path.join(dir, "entry.json");
      writeFileAtomic(target, sameText());
      const writers = Array.from({ length: 4 }, (_, w) => runWriter(target, String(w + 1), 15, "replace"));
      await whileReading(target, writers);
    },
    120_000,
  );
});
