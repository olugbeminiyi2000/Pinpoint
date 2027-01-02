import fs from "node:fs/promises";
import path from "node:path";
import type { Git } from "@pinpointjs/line-map";
import { readCommitWords, STATUS_WORDS, WAITING_FILES_MAX, type CommitLink, type WaitingAnswer } from "@pinpointjs/shared";
import { PinpointError, type ApiClient } from "./api-client";

const begin = (project: string) => `# >>> pinpoint ${project}`;
const end = (project: string) => `# <<< pinpoint ${project}`;
const SHEBANG = "#!/bin/sh";

export async function hookFile(codeDir: string, git: Git): Promise<string> {
  const out = await git(codeDir, ["rev-parse", "--git-path", "hooks/post-commit"]);
  if (out === null) throw new PinpointError(`${codeDir} is not inside a git repository, so there is no commit for a hook to follow.`);
  return path.resolve(codeDir, out.trim());
}

const quoted = (value: string) => `'${value.replace(/\\/g, "/").replace(/'/g, `'"'"'`)}'`;

function withoutBlock(text: string, project: string): string {
  const lines = text.split(/\r?\n/);
  const from = lines.indexOf(begin(project));
  const to = lines.indexOf(end(project), from);
  if (from === -1 || to === -1) return text;
  return [...lines.slice(0, from), ...lines.slice(to + 1)].join("\n");
}

export type HookPlace = { codeDir: string; project: string; server: string; node: string; bin: string };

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

export async function removeHook(codeDir: string, project: string, git: Git): Promise<{ file: string; removed: boolean }> {
  const file = await hookFile(codeDir, git);
  const before = await fs.readFile(file, "utf8").catch(() => null);
  if (before === null || !before.includes(begin(project))) return { file, removed: false };
  const after = withoutBlock(before, project).trimEnd();
  if (after === "" || after === SHEBANG) await fs.rm(file);
  else await fs.writeFile(file, `${after}\n`);
  return { file, removed: true };
}

export type HookResult = { links: CommitLink[]; reminder: WaitingAnswer | null };

export async function runHook(ctx: { codeDir: string; project: string; client: ApiClient }, git: Git): Promise<HookResult> {
  const out = await git(ctx.codeDir, ["log", "-1", "--format=%H%x00%B"]);
  if (out === null) throw new PinpointError("Could not read the last commit.");
  const zero = out.indexOf("\0");
  const commit = out.slice(0, zero).trim();
  const message = out.slice(zero + 1).trim();
  const words = readCommitWords(message, ctx.project);
  const named = new Set([...words.fixes, ...words.mentions]);
  const links = named.size === 0 ? [] : await ctx.client.reportCommits(ctx.project, [{ commit, message }]);
  return { links, reminder: await reminderFor(ctx, git, commit, named) };
}

async function reminderFor(ctx: { codeDir: string; project: string; client: ApiClient }, git: Git, commit: string, named: Set<string>): Promise<WaitingAnswer | null> {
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
