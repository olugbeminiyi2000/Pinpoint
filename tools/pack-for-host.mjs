// `npm run pack:host [folder]` (M5, D-185): makes installable copies of the two packages a host app
// adds (design.md 16.2), the build plugin and the loader, as npm tarballs in packed/ (or the folder
// given), for an app outside this repo such as a private copy of the real app:
//
//   npm install -D ../pinpoint/packed/pinpointjs-build-plugin-0.0.0-dev.abc1234.tgz
//
// In the repo they point at their TypeScript source and at Pinpoint's own shared package, which no
// other app has. Each copy here has only what runs: the bundle (shared code inside it), the
// command, plain type declarations written for host apps (host-types/, checked against the source
// by each package's host-types test), and the outside packages it needs. The repo's own dist/
// folders are left as they are. The version carries the commit, and the time when what goes in
// has changes not yet committed, so each copy is told apart.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const PACKAGES = [
  {
    dir: "packages/build-plugin",
    copy: [
      ["bin/pinpoint-build.cjs", "bin/pinpoint-build.cjs"],
      ["host-types/next.d.ts", "types/next.d.ts"],
    ],
    manifest: (source) => ({
      exports: { "./next": { types: "./types/next.d.ts", default: "./dist/next.cjs" }, "./loader": "./dist/loader.cjs", "./package.json": "./package.json" },
      bin: source.bin,
      // Babel stays outside the bundle; Pinpoint's own packages are inside it.
      dependencies: Object.fromEntries(Object.entries(source.dependencies ?? {}).filter(([name]) => !name.startsWith("@pinpointjs/"))),
    }),
  },
  {
    dir: "packages/loader",
    copy: [
      ["host-types/index.d.ts", "types/index.d.ts"],
      ["host-types/api.d.ts", "types/api.d.ts"],
    ],
    manifest: () => ({
      exports: { ".": { types: "./types/index.d.ts", default: "./dist/loader.js" }, "./package.json": "./package.json" },
    }),
  },
];

// The commit; with changes not yet committed in what goes into the copies, also the time, so a
// copy made after a change never shares a version with one made before it.
const PACKED_FROM = ["packages/build-plugin", "packages/loader", "packages/shared"];

function versionTag() {
  try {
    const commit = execFileSync("git", ["rev-parse", "--short=7", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
    const changed = execFileSync("git", ["status", "--porcelain", "--", ...PACKED_FROM], { cwd: root, encoding: "utf8" }).trim() !== "";
    return changed ? `${commit}.t${Math.floor(Date.now() / 1000)}` : commit;
  } catch {
    return "nogit";
  }
}

// A source map names each source file by its path from the map, which from the staging folder
// climbs through this computer's folders. Each is named as from the package's own dist/ instead
// (such as ../src/start.ts), as in the repo, so no folder of this computer is in the copy.
function relativeMaps(staged, home) {
  for (const file of fs.readdirSync(staged).filter((f) => f.endsWith(".map"))) {
    const map = JSON.parse(fs.readFileSync(path.join(staged, file), "utf8"));
    map.sources = map.sources.map((s) => path.relative(home, path.resolve(staged, s)).replaceAll("\\", "/"));
    fs.writeFileSync(path.join(staged, file), JSON.stringify(map));
  }
}

export function packForHost(out = path.join(root, "packed")) {
  fs.mkdirSync(out, { recursive: true });
  const made = [];
  const tag = versionTag();
  for (const pkg of PACKAGES) {
    const from = path.join(root, pkg.dir);
    const source = JSON.parse(fs.readFileSync(path.join(from, "package.json"), "utf8"));
    const stage = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-pack-"));
    try {
      const bundled = spawnSync(process.execPath, ["bundle.mjs"], { cwd: from, env: { ...process.env, PINPOINT_OUT_DIR: path.join(stage, "dist") }, encoding: "utf8" });
      if (bundled.status !== 0) throw new Error(`Bundling ${source.name} failed:\n${bundled.stdout}${bundled.stderr}`);
      relativeMaps(path.join(stage, "dist"), path.join(from, "dist"));
      for (const [file, to] of pkg.copy) {
        fs.mkdirSync(path.dirname(path.join(stage, to)), { recursive: true });
        fs.copyFileSync(path.join(from, file), path.join(stage, to));
      }
      const manifest = {
        name: source.name,
        version: `${source.version}-dev.${tag}`,
        description: source.description,
        type: source.type,
        engines: { node: ">=20.12" },
        ...pkg.manifest(source),
      };
      fs.writeFileSync(path.join(stage, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
      const packed = spawnSync("npm", ["pack", "--pack-destination", out, "--json"], { cwd: stage, encoding: "utf8", shell: process.platform === "win32" });
      if (packed.status !== 0) throw new Error(`Packing ${source.name} failed:\n${packed.stdout}${packed.stderr}`);
      made.push(path.join(out, JSON.parse(packed.stdout)[0].filename));
    } finally {
      fs.rmSync(stage, { recursive: true, force: true });
    }
  }
  return made;
}

// What the command says: where the copies are, and the line that installs them in the host app, as
// dev packages, since only the build and the dev server use them (design.md 16.2, D-191).
export function packedMessage(made) {
  return `Packed:\n${made.map((m) => `  ${m}`).join("\n")}\nIn the host app's folder, as dev packages:\n  npm install -D ${made.map((m) => `"${m}"`).join(" ")}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.stdout.write(packedMessage(packForHost(process.argv[2] ? path.resolve(process.argv[2]) : undefined)));
}
