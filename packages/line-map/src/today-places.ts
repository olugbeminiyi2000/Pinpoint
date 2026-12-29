// Where each place from a comment is in today's code (design.md 14.4, D-082), worked out on the
// developer's machine with git, for the brief's "today" lines (format-brief.ts).
//
// For each file:
// 1. If the file is gone, git is asked whether it was renamed since the comment's commit.
// 2. The change blocks between that commit and today's working copy move the line (hunks.ts).
// 3. Today's line is checked against the tag the place records, and the nearest line that opens
//    it is taken when it moved without the diff knowing (find-tag.ts).
//
// Paths in a comment are relative to the app's folder (`codeDir`), which may sit inside a larger
// repository, so git is run there and told to keep paths relative to it.
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import type { Location, TodayPlace } from "@pinpointjs/shared";
import { nearestTag, opensComponent } from "./find-tag";
import { mapLine, parseHunks, type Hunk } from "./hunks";

// Runs git in a folder and gives back what it wrote, or null when it failed.
export type Git = (cwd: string, args: string[]) => Promise<string | null>;

export const runGit: Git = (cwd, args) =>
  new Promise((done) => {
    execFile("git", ["-c", "core.quotepath=off", ...args], { cwd, maxBuffer: 64 * 1024 * 1024, windowsHide: true }, (error, stdout) => done(error ? null : stdout));
  });

// A path from a comment, if it stays inside the app's folder. A comment is made by anyone with
// the widget, so "../../somewhere" is never followed.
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

// The renames git sees between the commit and today, old path to new, relative to the folder.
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

// `madeBy`: the components that made the picked part (the anchor's owners, design.md 15). Only the
// innermost place records its own tag; a place where the part is used opens one of these
// components ("<FigureCard"), so a place with no tag is checked against them, unless the line the
// diff gives already opens a component: a chain of places all opening one of these, the nearest of
// any of them sent every place to the same line (M5, T-22, D-188).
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
    // Nothing to check with: only the diff can say, and without the commit nothing is known.
    if (!today.hunks) return null;
    return { kind: mapped.inChange ? "changed" : "moved", file: today.file, line: mapped.line };
  };
}
