// The git hook that links fixes from commit messages (design.md 12.4, D-091, D-113). After each
// commit, git runs .git/hooks/post-commit; ours sends the new commit's message to the server, which
// reads `Fixes SAMPLE-12` and links the fix as if `pinpoint fixed` had been run. It never stops or
// slows a commit: a post-commit hook runs after the commit is made, and ours always ends with
// success, saying a problem in one line.
//
//   pinpoint hook install   adds our lines to the hook (keeping any lines already there)
//   pinpoint hook remove    takes them out again (and the file, when nothing else was in it)
//   pinpoint hook run       what the hook runs: reads the last commit and sends it
//
// It also reminds (D-123): when the commit changes files that comments still waiting for a fix
// point to, and its message names none of them, it lists them, so a fix whose message forgot the
// number is not missed. It only reminds; nothing is changed by it.
import fs from "node:fs/promises";
import path from "node:path";
import type { Git } from "@pinpointjs/line-map";
import { readCommitWords, STATUS_WORDS, WAITING_FILES_MAX, type CommitLink, type WaitingAnswer } from "@pinpointjs/shared";
import { PinpointError, type ApiClient } from "./api-client";

// Our lines are kept between two markers naming the project, so a repository holding two apps can
// have one block for each, and other tools' lines in the same hook are left alone.
const begin = (project: string) => `# >>> pinpoint ${project}`;
const end = (project: string) => `# <<< pinpoint ${project}`;
const SHEBANG = "#!/bin/sh";

// Where git keeps this repository's post-commit hook (it may be moved with core.hooksPath).
export async function hookFile(codeDir: string, git: Git): Promise<string> {
  const out = await git(codeDir, ["rev-parse", "--git-path", "hooks/post-commit"]);
  if (out === null) throw new PinpointError(`${codeDir} is not inside a git repository, so there is no commit for a hook to follow.`);
  return path.resolve(codeDir, out.trim());
}

// In a shell script, every value is quoted: Windows paths have spaces, and nothing is run twice.
const quoted = (value: string) => `'${value.replace(/\\/g, "/").replace(/'/g, `'"'"'`)}'`;

function withoutBlock(text: string, project: string): string {
  const lines = text.split(/\r?\n/);
  const from = lines.indexOf(begin(project));
  const to = lines.indexOf(end(project), from);
  if (from === -1 || to === -1) return text;
  return [...lines.slice(0, from), ...lines.slice(to + 1)].join("\n");
}

export type HookPlace = { codeDir: string; project: string; server: string; node: string; bin: string };

// Adds our block (or puts a fresh one in place of ours), keeping every other line of the hook.
export async function installHook(place: HookPlace, git: Git): Promise<{ file: string; replaced: boolean }> {
  const file = await hookFile(place.codeDir, git);
  const before = await fs.readFile(file, "utf8").catch(() => null);
  const kept = before === null ? SHEBANG : withoutBlock(before, place.project).trimEnd();
  const block = [
    begin(place.project),
    `# Added by "pinpoint hook install"; "pinpoint hook remove" takes it out. Never stops a commit.`,
    `${quoted(place.node)} ${quoted(place.bin)} hook run --dir ${quoted(place.codeDir)} --project ${quoted(place.project)} --server ${quoted(place.server)} || true`,
    end(place.project),
  ];
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `${kept}\n${block.join("\n")}\n`);
  await fs.chmod(file, 0o755);
  return { file, replaced: before !== null && before.includes(begin(place.project)) };
}

// Takes our block out; the file goes too when only the first line is left.
export async function removeHook(codeDir: string, project: string, git: Git): Promise<{ file: string; removed: boolean }> {
  const file = await hookFile(codeDir, git);
  const before = await fs.readFile(file, "utf8").catch(() => null);
  if (before === null || !before.includes(begin(project))) return { file, removed: false };
  const after = withoutBlock(before, project).trimEnd();
  if (after === "" || after === SHEBANG) await fs.rm(file);
  else await fs.writeFile(file, `${after}\n`);
  return { file, removed: true };
}

// What the hook runs: the last commit's message, sent only when it names one of this project's
// comments. Null when it names none, so most commits never reach the server.
export type HookResult = { links: CommitLink[]; reminder: WaitingAnswer | null };

export async function runHook(ctx: { codeDir: string; project: string; client: ApiClient }, git: Git): Promise<HookResult> {
  const out = await git(ctx.codeDir, ["log", "-1", "--format=%H%x00%B"]);
  if (out === null) throw new PinpointError("Could not read the last commit.");
  const zero = out.indexOf("\0");
  const commit = out.slice(0, zero).trim();
  const message = out.slice(zero + 1).trim();
  // Only this project's own numbers: "UTF-8" or another project's number is never sent (D-118).
  const words = readCommitWords(message, ctx.project);
  const named = new Set([...words.fixes, ...words.mentions]);
  const links = named.size === 0 ? [] : await ctx.client.reportCommits(ctx.project, [{ commit, message }]);
  return { links, reminder: await reminderFor(ctx, git, commit, named) };
}

// The comments waiting for a fix that this commit's files hold, less those its message names.
// A reminder is never worth a problem line: anything that goes wrong here leaves it out.
async function reminderFor(ctx: { codeDir: string; project: string; client: ApiClient }, git: Git, commit: string, named: Set<string>): Promise<WaitingAnswer | null> {
  // Paths from the app's folder, as comments keep them; files outside it are left out.
  const out = await git(ctx.codeDir, ["diff-tree", "--no-commit-id", "--name-only", "-r", "--root", "--relative", "-z", commit]);
  if (out === null) return null;
  const files = out.split("\0").filter(Boolean).slice(0, WAITING_FILES_MAX);
  if (files.length === 0) return null;
  try {
    const answer = await ctx.client.waitingAt(ctx.project, files);
    const comments = answer.comments.filter((c) => !named.has(c.number));
    const total = answer.total - (answer.comments.length - comments.length);
    return total === 0 ? null : { comments, total };
  } catch {
    return null;
  }
}

// What the hook prints for a reminder, each line after the first indented.
export const REMINDER_SHOWN = 5;
export function reminderLines(reminder: WaitingAnswer): string[] {
  const { comments, total } = reminder;
  const shown = comments.slice(0, REMINDER_SHOWN);
  const lines = [`this commit changes files that ${total === 1 ? "a comment waiting for a fix points" : `${total} comments waiting for a fix point`} to:`];
  for (const c of shown) {
    const name = c.title ?? c.plain_name;
    lines.push(`  ${c.number}${name ? ` "${name}"` : ""}, ${STATUS_WORDS[c.status]}, in ${c.file}`);
  }
  if (total > shown.length) lines.push(`  and ${total - shown.length} more.`);
  const first = shown[0]?.number ?? "the number";
  lines.push(`If it fixes one, add "Fixes ${first}" to its message with: git commit --amend`);
  return lines;
}
