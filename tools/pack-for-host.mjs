import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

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

function commandPackage(dir, { entry, outfile, bin, define = {} }) {
  return {
    dir,
    release: true,
    bundle: async (stage, from) => {
      const result = await build({
        entryPoints: [path.join(from, entry)],
        outfile: path.join(stage, outfile),
        bundle: true,
        platform: "node",
        format: "esm",
        target: "node20",
        sourcemap: true,
        metafile: true,
        define,
        logLevel: "warning",
        plugins: [outsidePackages],
      });
      const used = new Set(Object.values(result.metafile.outputs).flatMap((o) => o.imports.filter((i) => i.external && !i.path.startsWith("node:")).map((i) => packageName(i.path))));
      return { dependencies: Object.fromEntries([...used].sort().map((name) => [name, versionAsked(name)])) };
    },
    bin,
  };
}

const outsidePackages = {
  name: "outside-packages",
  setup(b) {
    b.onResolve({ filter: /^[^./]/ }, (args) =>
      args.kind === "entry-point" || path.isAbsolute(args.path) || args.path.startsWith("@pinpointjs/") ? undefined : { path: args.path, external: true },
    );
  },
};
const packageName = (spec) => spec.split("/").slice(0, spec.startsWith("@") ? 2 : 1).join("/");
function versionAsked(name) {
  for (const dir of fs.readdirSync(path.join(root, "packages"))) {
    const file = path.join(root, "packages", dir, "package.json");
    if (!fs.existsSync(file)) continue;
    const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
    const version = manifest.dependencies?.[name];
    if (version) return version;
  }
  if (["fs", "path", "os", "url", "crypto", "child_process", "process", "util", "events", "stream", "http", "https", "net", "zlib", "readline", "buffer", "worker_threads", "module", "assert", "tty", "dns", "timers"].includes(name.split("/")[0]))
    throw new Error(`${name} is part of Node: import it as node:${name}`);
  throw new Error(`No package of the repo asks for ${name}, which a copy imports.`);
}

const RELEASE_ONLY = [
  commandPackage("packages/cli", { entry: "src/main.ts", outfile: "dist/main.js", bin: { "bin/pinpoint.mjs": 'const { main } = await import("../dist/main.js");\nawait main();' } }),
  commandPackage("packages/mcp", { entry: "src/main.ts", outfile: "dist/main.js", bin: { "bin/pinpoint-mcp.mjs": 'const { main } = await import("../dist/main.js");\nawait main();' } }),
  {
    ...commandPackage("packages/server", {
      entry: "src/main.ts",
      outfile: "dist/server/main.js",
      bin: { "bin/pinpoint-server.mjs": 'await import("../dist/server/main.js");' },
      define: { __PACKED_COPY__: "true" },
    }),
    folders: [
      ["packages/server/migrations", "migrations"],
      ["packages/widget/dist", "widget"],
      ["packages/inbox/dist", "inbox"],
    ],
  },
];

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

function relativeMaps(staged, home) {
  for (const file of fs.readdirSync(staged, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".map"))) {
    const at = path.join(staged, file);
    const map = JSON.parse(fs.readFileSync(at, "utf8"));
    map.sources = map.sources.map((s) => path.relative(path.dirname(path.join(home, file)), path.resolve(path.dirname(at), s)).replaceAll("\\", "/"));
    fs.writeFileSync(at, JSON.stringify(map));
  }
}

const releaseFields = (source) => ({
  keywords: source.keywords,
  license: source.license,
  homepage: source.homepage,
  repository: source.repository,
  bugs: source.bugs,
  publishConfig: { access: "public" },
});

export async function packForHost(out = path.join(root, "packed"), { release = false } = {}) {
  fs.mkdirSync(out, { recursive: true });
  const made = [];
  const tag = release ? "" : versionTag();
  for (const pkg of release ? [...PACKAGES, ...RELEASE_ONLY] : PACKAGES) {
    const from = path.join(root, pkg.dir);
    const source = JSON.parse(fs.readFileSync(path.join(from, "package.json"), "utf8"));
    for (const [folder] of pkg.folders ?? []) {
      if (!fs.existsSync(path.join(root, folder))) throw new Error(`${source.name} needs ${folder}, which is not there: build it first.`);
    }
    const stage = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-pack-"));
    try {
      let bundled = {};
      if (pkg.bundle) bundled = await pkg.bundle(stage, from);
      else {
        const ran = spawnSync(process.execPath, ["bundle.mjs"], { cwd: from, env: { ...process.env, PINPOINT_OUT_DIR: path.join(stage, "dist") }, encoding: "utf8" });
        if (ran.status !== 0) throw new Error(`Bundling ${source.name} failed:\n${ran.stdout}${ran.stderr}`);
      }
      relativeMaps(path.join(stage, "dist"), path.join(from, "dist"));
      for (const [file, to] of pkg.copy ?? []) {
        fs.mkdirSync(path.dirname(path.join(stage, to)), { recursive: true });
        fs.copyFileSync(path.join(from, file), path.join(stage, to));
      }
      for (const [folder, to] of pkg.folders ?? []) fs.cpSync(path.join(root, folder), path.join(stage, to), { recursive: true });
      for (const [file, body] of Object.entries(pkg.bin ?? {})) {
        fs.mkdirSync(path.dirname(path.join(stage, file)), { recursive: true });
        fs.writeFileSync(path.join(stage, file), `#!/usr/bin/env node\n${body}\n`);
      }
      if (release) for (const file of ["README.md", "LICENSE"]) {
        if (!fs.existsSync(path.join(from, file))) throw new Error(`${source.name} has no ${file}, which npm shows on its page.`);
        fs.copyFileSync(path.join(from, file), path.join(stage, file));
      }
      const manifest = {
        name: source.name,
        version: release ? source.version : `${source.version}-dev.${tag}`,
        description: source.description,
        ...(release ? releaseFields(source) : {}),
        type: source.type,
        engines: { node: ">=20.12" },
        ...(pkg.manifest ? pkg.manifest(source) : { bin: Object.fromEntries(Object.entries(source.bin ?? {}).map(([name, file]) => [name, file.replace(/^\.\//, "")])), ...bundled }),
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

export function packedMessage(made) {
  return `Packed:\n${made.map((m) => `  ${m}`).join("\n")}\nIn the host app's folder, as dev packages:\n  npm install -D ${made.map((m) => `"${m}"`).join(" ")}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const release = process.argv.includes("--release");
  const folder = process.argv.slice(2).find((a) => !a.startsWith("--"));
  const made = await packForHost(folder ? path.resolve(folder) : undefined, { release });
  process.stdout.write(release ? `Packed for npm:\n${made.map((m) => `  ${m}`).join("\n")}\n` : packedMessage(made));
}
