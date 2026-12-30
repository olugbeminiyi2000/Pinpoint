// `npm run pack:release` (M6, D-206): makes the five copies published on npm, in packed/release/,
// from the last commit and nothing else. In a fresh Docker container, on the Node.js image the
// server's own image is built on, it takes the committed files (git archive), installs exactly what
// package-lock.json names, builds the widget and the inbox, and runs
// `node tools/pack-for-host.mjs --release`. Changes not yet committed to what goes into a copy stop
// it, so a published version is always one commit of the repository.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "packed", "release");
// What goes into the copies: a change here, not yet committed, would not be in them.
const PACKED_FROM = ["packages", "tools/pack-for-host.mjs", "package.json", "package-lock.json"];
const image = /ARG NODE_IMAGE=(\S+)/.exec(fs.readFileSync(path.join(root, "Dockerfile"), "utf8"))?.[1];
if (!image) throw new Error("The Node.js image is not named in the Dockerfile (ARG NODE_IMAGE).");

const changed = execFileSync("git", ["status", "--porcelain", "--", ...PACKED_FROM], { cwd: root, encoding: "utf8" }).trim();
if (changed) {
  process.stderr.write(`Not packed: these are changed and not committed, so the copies would not be one commit:\n${changed}\n`);
  process.exit(1);
}
const commit = execFileSync("git", ["rev-parse", "--short=7", "HEAD"], { cwd: root, encoding: "utf8" }).trim();

const work = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-release-"));
try {
  const tar = path.join(work, "source.tar");
  execFileSync("git", ["archive", "--format=tar", "-o", tar, "HEAD"], { cwd: root });
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const steps = [
    "mkdir /app && cd /app && tar -xf /source.tar",
    "npm ci --no-audit --no-fund --loglevel=error",
    "npm run build -w @pinpointjs/widget && npm run build -w @pinpointjs/inbox",
    "node tools/pack-for-host.mjs --release /out",
  ].join(" && ");
  // Docker on Windows takes C:/... paths; Git Bash would turn /out into a Windows path without
  // MSYS_NO_PATHCONV.
  const mount = (from, to, mode = "") => ["-v", `${from.replaceAll("\\", "/")}:${to}${mode}`];
  const ran = spawnSync("docker", ["run", "--rm", ...mount(tar, "/source.tar", ":ro"), ...mount(out, "/out"), image, "sh", "-c", steps], {
    stdio: "inherit",
    env: { ...process.env, MSYS_NO_PATHCONV: "1" },
  });
  if (ran.status !== 0) process.exit(ran.status ?? 1);
  const made = fs.readdirSync(out).filter((f) => f.endsWith(".tgz"));
  process.stdout.write(`\nPacked from commit ${commit}, in packed/release/:\n${made.map((f) => `  ${f}`).join("\n")}\n`);
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
