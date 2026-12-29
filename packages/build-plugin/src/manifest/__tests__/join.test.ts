import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { BuildManifest, Piece } from "@pinpointjs/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildPaths, type BuildPaths } from "../../build/paths";
import { stampWithCache } from "../../cache/stamp-with-cache";
import { checkOutput } from "../check-output";
import { fingerprint, joinBuild, type JoinInputs } from "../join";

let paths: BuildPaths;
let inputs: JoinInputs;
const table = { "src/a.tsx": "aaaaaaaa", "src/b.tsx": "bbbbbbbb", "src/n.tsx": "nnnnnnnn" };
beforeEach(() => {
  paths = buildPaths(fs.mkdtempSync(path.join(os.tmpdir(), "pp-join-")));
  fs.mkdirSync(path.join(paths.root, "src"));
  fs.writeFileSync(path.join(paths.root, "src/a.tsx"), `"use client";\nexport const A = () => <p><B /></p>;`);
  fs.writeFileSync(path.join(paths.root, "src/b.tsx"), `export function B() { return <span />; }\nexport function Pass({ children }) { return children; }`);
  fs.writeFileSync(path.join(paths.root, "src/n.tsx"), `export const n = 1;`);
  inputs = {
    paths,
    settings: { project: "sample", sourceFolders: ["src"], sharedFolders: [], distDir: ".next" },
    table,
    commit: { commit: "60b66de2f1c3a4b5d6e7f8091a2b3c4d5e6f7a8b", changed: false },
    plugin: "p1",
    now: new Date("2026-12-14T00:00:00Z"),
  };
});
afterEach(() => fs.rmSync(paths.root, { recursive: true, force: true }));

// Stands in for Next: writes the built app with the ids given.
function builtApp(text: string): void {
  fs.mkdirSync(path.join(paths.root, ".next/server/app"), { recursive: true });
  fs.writeFileSync(path.join(paths.root, ".next/server/app/index.html"), text);
}

describe("the join", () => {
  it("makes each file's piece, stores it once under its fingerprint, and lists it by file code", async () => {
    builtApp(`<p data-pp="aaaaaaaa0"><span data-pp="bbbbbbbb0" data-pp-sc="aaaaaaaa1"></span></p>`);
    const result = await joinBuild(inputs);
    expect(result).toMatchObject({ files: 2, ids: 3, idsInBuild: 3, noRoot: [{ file: "src/b.tsx", component: "Pass" }] });
    const manifest = JSON.parse(fs.readFileSync(paths.manifest, "utf8")) as BuildManifest;
    expect(manifest).toMatchObject({ project: "sample", commit: "60b66de2f1c3a4b5d6e7f8091a2b3c4d5e6f7a8b", changed: false, created_at: "2026-12-14T00:00:00.000Z", shared_folders: [] });
    // A file with no stamped tag is left out.
    expect(Object.keys(manifest.files)).toEqual(["aaaaaaaa", "bbbbbbbb"]);
    const a = manifest.files.aaaaaaaa!;
    const stored = fs.readFileSync(path.join(paths.store, `${a.piece}.json`), "utf8");
    expect(fingerprint(stored)).toBe(a.piece);
    expect((JSON.parse(stored) as Piece).elements.map((e) => e.tag)).toEqual(["p", "B"]);
  });

  it("finds what the loader stored, with the same inputs", async () => {
    const cache = { cacheDir: paths.cache, plugin: "p1", sourceFolders: ["src"], sharedFolders: [] };
    const source = fs.readFileSync(path.join(paths.root, "src/a.tsx"), "utf8");
    await stampWithCache(source, { file: "src/a.tsx", mode: "build", code: "aaaaaaaa" }, cache);
    const entries = () => fs.readdirSync(paths.cache, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".json")).length;
    expect(entries()).toBe(1);
    builtApp(`<p data-pp="aaaaaaaa0">`);
    await joinBuild(inputs);
    expect(entries()).toBe(3); // a.tsx found; b.tsx and n.tsx stamped and added
  });

  it("stops when the built app holds an id the manifest does not know", async () => {
    builtApp(`<p data-pp="aaaaaaaa0"></p><i data-pp="aaaaaaaa9"></i>`);
    await expect(joinBuild(inputs)).rejects.toThrow(/1 ids the manifest does not know, such as aaaaaaaa9 in server[\\/]app[\\/]index\.html/);
    expect(fs.existsSync(paths.manifest)).toBe(false);
  });

  it("stops when no stamped id reached the built app", async () => {
    builtApp(`<p></p>`);
    await expect(joinBuild(inputs)).rejects.toThrow(/no stamped id reached the built app/);
  });

  it("stops when a source file is gone", async () => {
    builtApp(`<p data-pp="aaaaaaaa0">`);
    fs.rmSync(path.join(paths.root, "src/b.tsx"));
    await expect(joinBuild(inputs)).rejects.toThrow(/src\/b\.tsx was removed during the build/);
  });
});

describe("reading the ids in the built app", () => {
  const pieces = new Map<string, Piece>([["aaaaaaaa", { file: "src/a.tsx", code: "aaaaaaaa", noRoot: [], elements: [{ line: 1, col: 0, tag: "p", kind: "drawn", component: null }] }]]);

  it("reads attributes, props in code, and escaped props in Next's payloads, and passes over Next's cache", () => {
    const dist = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "pp-out-")), ".next");
    fs.mkdirSync(path.join(dist, "static/chunks"), { recursive: true });
    fs.mkdirSync(path.join(dist, "cache"), { recursive: true });
    fs.writeFileSync(path.join(dist, "static/chunks/a.js"), `e("p",{className:"x","data-pp":"aaaaaaaa0"});self.__next_f.push([1,"{\\"data-pp-sc\\":\\"zzzzzzzz1 aaaaaaaa0\\"}"])`);
    fs.writeFileSync(path.join(dist, "cache/old.js"), `{"data-pp":"yyyyyyyy0"}`);
    fs.writeFileSync(path.join(dist, "static/chunks/b.js"), `{"data-pp-at":[a?.["data-pp-at"]]}`); // the pass-on's code, not an id
    const result = checkOutput(dist, pieces);
    expect(result.found).toBe(2);
    expect(result.unknown.map((u) => u.id)).toEqual(["zzzzzzzz1"]);
    fs.rmSync(path.dirname(dist), { recursive: true, force: true });
  });
});
