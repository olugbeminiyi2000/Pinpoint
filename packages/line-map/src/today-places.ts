import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import type { Location, TodayPlace } from "@pinpointjs/shared";
import { nearestTag, opensComponent } from "./find-tag";
import { mapLine, parseHunks, type Hunk } from "./hunks";

export type Git = (cwd: string, args: string[]) => Promise<string | null>;

export const runGit: Git = (cwd, args) =>
  new Promise((done) => {
    execFile("git", ["-c", "core.quotepath=off", ...args], { cwd, maxBuffer: 64 * 1024 * 1024, windowsHide: true }, (error, stdout) => done(error ? null : stdout));
  });

function inside(codeDir: string, file: string): string | null {
  const full = path.resolve(codeDir, file);
  const rel = path.relative(codeDir, full);
  return rel && !rel.startsWith("..") && !path.isAbsolute(rel) ? full : null;
}

async function readLines(full: string): Promise<string[] | null> {
  try {
    return (await fs.readFile(full, "utf8")).split(/\r?\n/);
  } catch {
    return null;
  }
}

async function renamesSince(git: Git, codeDir: string, commit: string): Promise<Map<string, string>> {
  const out = await git(codeDir, ["diff", "--relative", "-M", "--name-status", "-z", commit]);
  const renames = new Map<string, string>();
  const parts = (out ?? "").split("\0");
  for (let i = 0; i < parts.length; ) {
    const status = parts[i] ?? "";
    if (status.startsWith("R") || status.startsWith("C")) {
      if (status.startsWith("R")) renames.set(parts[i + 1]!, parts[i + 2]!);
      i += 3;
    } else i += status ? 2 : 1;
  }
  return renames;
}

type FileToday = { file: string; lines: string[]; hunks: Hunk[] | null } | { gone: true };

export type TodayOptions = { madeBy?: readonly string[]; git?: Git };

export async function todayPlaces(codeDir: string, commit: string | null, places: readonly Location[], { madeBy = [], git = runGit }: TodayOptions = {}): Promise<(place: Location) => TodayPlace | null> {
  const known = commit !== null && (await git(codeDir, ["cat-file", "-e", `${commit}^{commit}`])) !== null;
  let renames: Map<string, string> | null = null;
  const files = new Map<string, FileToday | null>();

  for (const file of new Set(places.map((place) => place.file))) {
    if (!inside(codeDir, file)) {
      files.set(file, null);
      continue;
    }
    let now = file;
    let lines = await readLines(inside(codeDir, now)!);
    if (!lines && known) {
      renames ??= await renamesSince(git, codeDir, commit!);
      const moved = renames.get(file);
      if (moved && inside(codeDir, moved)) {
        now = moved;
        lines = await readLines(inside(codeDir, now)!);
      }
    }
    if (!lines) {
      files.set(file, { gone: true });
      continue;
    }
    const diff = known ? await git(codeDir, ["diff", "--relative", "-U0", "--no-color", "--no-ext-diff", "-M", commit!, "--", ...(now === file ? [file] : [file, now])]) : null;
    files.set(file, { file: now, lines, hunks: diff === null ? null : parseHunks(diff) });
  }

  return (place) => {
    const today = files.get(place.file);
    if (!today) return null;
    if ("gone" in today) return { kind: "gone" };
    const mapped = today.hunks ? mapLine(today.hunks, place.line) : { line: place.line, inChange: false };
    if (!place.tag && today.hunks && opensComponent(today.lines[mapped.line - 1])) return { kind: mapped.inChange ? "changed" : "moved", file: today.file, line: mapped.line };
    const tags = place.tag ? [place.tag] : madeBy;
    if (tags.length) {
      const found = nearestTag(today.lines, tags, mapped.line);
      if (found !== null) return { kind: mapped.inChange ? "changed" : "moved", file: today.file, line: found };
      return { kind: "changed", file: today.file, line: Math.min(mapped.line, today.lines.length) };
    }
    if (!today.hunks) return null;
    return { kind: mapped.inChange ? "changed" : "moved", file: today.file, line: mapped.line };
  };
}
