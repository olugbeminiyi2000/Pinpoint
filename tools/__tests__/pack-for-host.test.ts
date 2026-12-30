// npm run pack:host (M5, D-185): the copies of the build plugin and the loader made for apps outside
// the repo install on their own: nothing of Pinpoint's own packages left to find, every file they
// name is in them, no folder of this computer is written in them, and the repo's dist/ is left
// as it was.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error: a plain .mjs script, with no types of its own
import { packForHost, packedMessage } from "../pack-for-host.mjs";

const root = path.resolve(__dirname, "../..");
const out = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-packed-"));
const DIST = ["packages/build-plugin/dist/next.cjs", "packages/loader/dist/loader.js"].map((f) => path.join(root, f));
let made: string[] = [];
let before: number[] = [];

type Manifest = { name: string; version: string; private?: boolean; exports: Record<string, string | Record<string, string>>; bin?: Record<string, string>; dependencies?: Record<string, string> };

function unpacked(tarball: string): string {
  const into = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-unpacked-"));
  // Relative paths only: Git's tar takes the "C:" of a Windows path for another computer.
  const ran = spawnSync("tar", ["-xzf", path.relative(into, tarball).replaceAll("\\", "/")], { cwd: into, encoding: "utf8" });
  if (ran.status !== 0) throw new Error(ran.stderr);
  return path.join(into, "package");
}

const files = (dir: string): string[] => fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => fs.statSync(path.join(dir, f)).isFile());

beforeAll(async () => {
  before = DIST.map((f) => (fs.existsSync(f) ? fs.statSync(f).mtimeMs : 0));
  made = await packForHost(out);
}, 120_000);

afterAll(() => fs.rmSync(out, { recursive: true, force: true }));

describe("the copies made for host apps", () => {
  it("are installed as dev packages, as the command says (D-191)", () => {
    expect(packedMessage(["/a/x.tgz", "/a/y.tgz"])).toBe('Packed:\n  /a/x.tgz\n  /a/y.tgz\nIn the host app\'s folder, as dev packages:\n  npm install -D "/a/x.tgz" "/a/y.tgz"\n');
  });

  it("are one tarball each for the build plugin and the loader, named with the commit", () => {
    expect(made.map((m) => path.basename(m).replace(/-\d+\.\d+\.\d+-dev\.([0-9a-f]{7}(\.t\d{10})?|nogit)\.tgz$/, ""))).toEqual(["pinpointjs-build-plugin", "pinpointjs-loader"]);
  });

  it("need nothing of Pinpoint's own, and hold every file they name", () => {
    for (const tarball of made) {
      const dir = unpacked(tarball);
      const manifest = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")) as Manifest;
      expect(manifest.private).toBeUndefined();
      expect(Object.keys(manifest.dependencies ?? {}).filter((name) => name.startsWith("@pinpointjs/"))).toEqual([]);
      const named = [...Object.values(manifest.exports).flatMap((e) => (typeof e === "string" ? [e] : Object.values(e))), ...Object.values(manifest.bin ?? {})];
      for (const file of named) expect(fs.existsSync(path.join(dir, file)), `${manifest.name}: ${file}`).toBe(true);
      expect(files(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".d.ts"))).toEqual([]);
    }
  });

  it("keep Babel as the build plugin's only outside packages, and the loader with none", () => {
    const [plugin, loader] = made.map((m) => JSON.parse(fs.readFileSync(path.join(unpacked(m), "package.json"), "utf8")) as Manifest);
    expect(Object.keys(plugin!.dependencies ?? {}).sort()).toEqual(["@babel/core", "@babel/types"]);
    expect(loader!.dependencies).toBeUndefined();
  });

  it("have no folder of this computer written in them", () => {
    const folders = [root, os.homedir(), path.basename(root)].flatMap((f) => [f, f.replaceAll("\\", "/")]);
    for (const tarball of made) {
      const dir = unpacked(tarball);
      for (const file of files(dir)) {
        const text = fs.readFileSync(path.join(dir, file), "utf8");
        for (const folder of folders) expect(text.includes(folder), `${file} names ${folder}`).toBe(false);
      }
    }
  });

  it("give a loader that runs as the app imports it", () => {
    const dir = unpacked(made[1]!);
    // In a Node of its own: the test runner loads nothing from outside the repo.
    const url = pathToFileURL(path.join(dir, "dist/loader.js")).href;
    const ran = spawnSync(process.execPath, ["--input-type=module", "-e", `const m = await import(${JSON.stringify(url)}); console.log(Object.keys(m).join(","), typeof m.startPinpoint);`], { encoding: "utf8" });
    expect(ran.stderr).toBe("");
    expect(ran.stdout.trim()).toBe("startPinpoint function");
  });

  it("leave the repo's own dist/ as it was", () => {
    expect(DIST.map((f) => (fs.existsSync(f) ? fs.statSync(f).mtimeMs : 0))).toEqual(before);
  });
});
