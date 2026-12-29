import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { BuildManifest, Piece } from "@pinpointjs/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { splitId } from "../ids/element-id";

// A real stamped build of the sample app (design.md 20, risk R1): Next 16 with Turbopack runs the
// loader, the join makes the manifest, and every id in the pages leads back to the right tag in
// the source. It builds twice, and checks the second build: that one reuses Turbopack's cache and
// skips the loader, which once left the manifest empty (D-042). It builds into a folder of its
// own, so a running copy of the app is not disturbed. About two minutes; set PP_SKIP_BUILD=1 to
// reuse the last build while working on the checks.

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.resolve(here, "../../../../apps/sample");
const distDir = ".next-pinpoint-test";
const pinpoint = path.join(app, ".pinpoint/build");

function htmlFiles(dir: string): string[] {
  return fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".html")).map((f) => path.join(dir, f));
}

let manifest: BuildManifest;
let secondBuild = "";
const pieces = new Map<string, Piece>();

// Not run with execFileSync: a build blocking the test process for a minute starves Vitest's own
// messages to it, which then time out.
function build(): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "npm",
      ["run", "build:pinpoint"],
      { cwd: app, env: { ...process.env, SAMPLE_DIST_DIR: distDir, NEXT_TELEMETRY_DISABLED: "1" }, shell: true, maxBuffer: 64 * 1024 * 1024 },
      (err, stdout, stderr) => (err ? reject(new Error(`${err.message}\n${stdout}\n${stderr}`)) : resolve(stdout)),
    );
  });
}

beforeAll(async () => {
  if (process.env.PP_SKIP_BUILD !== "1") {
    // Retries: on Windows the virus scanner can hold a just-built file for a moment.
    fs.rmSync(path.join(app, distDir), { recursive: true, force: true, maxRetries: 10 });
    await build();
    secondBuild = await build();
  }
  manifest = JSON.parse(fs.readFileSync(path.join(pinpoint, "manifest.json"), "utf8")) as BuildManifest;
  for (const { piece } of Object.values(manifest.files)) {
    pieces.set(piece, JSON.parse(fs.readFileSync(path.join(pinpoint, "store", `${piece}.json`), "utf8")) as Piece);
  }
}, 600_000);

// The tag written at an element's place in the source: "<span" for { tag: "span" }.
function tagAt(file: string, line: number, col: number): string {
  const text = fs.readFileSync(path.join(app, file), "utf8").split(/\r?\n/)[line - 1] ?? "";
  return text.slice(col, col + 1 + text.slice(col + 1).search(/[\s/>]|$/));
}

describe("a stamped build of the sample app", () => {
  it.skipIf(process.env.PP_SKIP_BUILD === "1")("on a rebuild from Turbopack's cache, finds every id of the built app in the manifest", () => {
    expect(secondBuild).toMatch(/Pinpoint: stamped \d+ tags in \d+ files; all \d+ ids in the built app found/);
  });

  it("writes a manifest for the project, with the shared folders", () => {
    expect(manifest.project).toBe("sample");
    expect(manifest.shared_folders).toEqual(["src/components", "src/hooks", "src/lib"]);
    expect(Object.keys(manifest.files).length).toBeGreaterThan(30);
  });

  it("leads every id in the pages back to its tag in the source", () => {
    const ids = new Set<string>();
    for (const file of htmlFiles(path.join(app, distDir, "server/app"))) {
      const html = fs.readFileSync(file, "utf8");
      for (const m of html.matchAll(/data-pp(?:-at|-sc)?="([^"]+)"/g)) for (const id of m[1]!.split(" ")) ids.add(id);
    }
    expect(ids.size).toBeGreaterThan(100);
    for (const id of ids) {
      const parts = splitId(id);
      expect(parts, id).not.toBeNull();
      const entry = manifest.files[parts!.code];
      expect(entry, `file code of ${id}`).toBeDefined();
      const element = pieces.get(entry!.piece)!.elements[parts!.position];
      expect(element, `element of ${id}`).toBeDefined();
      expect(tagAt(entry!.file, element!.line, element!.col), `${id} at ${entry!.file}:${element!.line}`).toBe(`<${element!.tag}`);
    }
  });

  it("stamps the page's drawn elements and the uses of server components", () => {
    const html = fs.readFileSync(path.join(app, distDir, "server/app/index.html"), "utf8");
    expect(html).toMatch(/<main[^>]* data-pp="[a-z0-9]{9,}"/);
    expect(html).toContain("data-pp-sc=");
  });

  it("writes no source path into the pages", () => {
    for (const file of htmlFiles(path.join(app, distDir, "server/app"))) {
      expect(fs.readFileSync(file, "utf8"), file).not.toMatch(/data-pp[^=]*="[^"]*src\//);
    }
  });
});
