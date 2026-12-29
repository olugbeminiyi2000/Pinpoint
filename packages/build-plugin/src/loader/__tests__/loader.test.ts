import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildPaths } from "../../build/paths";
import { stampForBuild } from "../loader";
import type { LoaderOptions } from "../loader-options";

let app: string;
let loaderFile: string;
let options: LoaderOptions;
beforeEach(() => {
  app = fs.mkdtempSync(path.join(os.tmpdir(), "pp-loader-"));
  loaderFile = path.join(app, "loader.cjs");
  fs.writeFileSync(loaderFile, "// plugin v1");
  options = { root: app, mode: "build", sourceFolders: ["src"], sharedFolders: [], plugin: "", clashes: "" };
  fs.mkdirSync(path.join(app, ".pinpoint/build"), { recursive: true });
  fs.writeFileSync(buildPaths(app).fileCodes, JSON.stringify({ "src/a.tsx": "aaaaaaaa" }));
});
afterEach(() => fs.rmSync(app, { recursive: true, force: true }));

const source = `"use client";\nexport const A = () => <p>hi</p>;`;
const cacheFiles = () => fs.readdirSync(buildPaths(app).cache, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".json"));

describe("the loader", () => {
  it("stamps a file and keeps it in the cache, so the second pass is a lookup", async () => {
    const file = path.join(app, "src/a.tsx");
    const first = await stampForBuild(source, file, options, loaderFile);
    expect(first.code).toContain('data-pp="aaaaaaaa0"');
    expect(first.piece?.elements).toHaveLength(1);
    expect(cacheFiles()).toHaveLength(1);
    expect(await stampForBuild(source, file, options, loaderFile)).toEqual(first);
    expect(cacheFiles()).toHaveLength(1);
  });

  it("makes a new entry when the text changes", async () => {
    const file = path.join(app, "src/a.tsx");
    await stampForBuild(source, file, options, loaderFile);
    await stampForBuild(source.replace("<p>", "<p><b />"), file, options, loaderFile);
    expect(cacheFiles()).toHaveLength(2);
  });

  it("stops on a file that is not in the file-code table", async () => {
    await expect(stampForBuild(source, path.join(app, "src/new.tsx"), options, loaderFile)).rejects.toThrow(/src\/new\.tsx is not in the file-code table/);
  });

  it("needs no table in dev mode", async () => {
    const result = await stampForBuild(source, path.join(app, "src/new.tsx"), { ...options, mode: "dev" }, loaderFile);
    expect(result.code).toContain('data-pp="src/new.tsx:2:23"');
    expect(result.piece).toBeNull();
  });
});
