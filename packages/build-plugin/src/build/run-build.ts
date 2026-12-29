import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pruneCache } from "../cache/stamp-cache";
import { pluginFingerprint } from "../cache/stamp-with-cache";
import type { FileCodeTable } from "../ids/file-code-table";
import { joinBuild, type JoinResult } from "../manifest/join";
import type { SavedSettings } from "../next/with-pinpoint";
import { gitCommit } from "./git-commit";
import { buildPaths } from "./paths";

// The pinpoint-build command (design.md 4.6, 4.7):
//   pinpoint-build next build          stamps the build and writes its manifest
//   pinpoint-build --dev next dev      stamps readable ids while developing (design.md 15)
// Before the command: removes the last build's files and trims the stamping cache. This is done
// here and not in next.config, because Next can load its config more than once in one build.
// After a build: the join makes the manifest and checks the built app against it (join.ts).

export type RunResult = { exitCode: number; join: JoinResult | null };

// A dev run only trims the cache: it writes no manifest, so the last build's stays.
export function prepare(root: string, dev = false): void {
  const paths = buildPaths(root);
  pruneCache(paths.cache);
  if (dev) return;
  fs.rmSync(paths.manifest, { force: true });
  fs.rmSync(paths.fileCodes, { force: true });
  fs.rmSync(paths.settings, { force: true });
}

export function join(root: string, loaderFile = path.join(__dirname, "loader.cjs")): Promise<JoinResult> {
  const paths = buildPaths(root);
  if (!fs.existsSync(paths.settings) || !fs.existsSync(paths.fileCodes)) {
    throw new Error("Pinpoint: the build stamped nothing. Is next.config wrapped with withPinpoint?");
  }
  const settings = JSON.parse(fs.readFileSync(paths.settings, "utf8")) as SavedSettings;
  const table = JSON.parse(fs.readFileSync(paths.fileCodes, "utf8")) as FileCodeTable;
  return joinBuild({ paths, settings, table, commit: gitCommit(root), plugin: pluginFingerprint(loaderFile) });
}

function runCommand(command: string[], env: NodeJS.ProcessEnv, cwd: string): Promise<number> {
  return new Promise((resolve, reject) => {
    // Through the shell, so "next" is found in node_modules/.bin as in an npm script.
    const child = spawn(command.join(" "), { cwd, env, stdio: "inherit", shell: true });
    child.on("error", reject);
    child.on("exit", (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
}

export async function runBuild(args: string[], root = process.cwd()): Promise<RunResult> {
  const dev = args[0] === "--dev";
  const command = dev ? args.slice(1) : args;
  if (command.length === 0) throw new Error("Pinpoint: give the command to run, such as: pinpoint-build next build");
  prepare(root, dev);
  const exitCode = await runCommand(command, { ...process.env, PINPOINT_BUILD: dev ? "dev" : "1" }, root);
  if (dev || exitCode !== 0) return { exitCode, join: null };
  return { exitCode, join: await join(root) };
}
