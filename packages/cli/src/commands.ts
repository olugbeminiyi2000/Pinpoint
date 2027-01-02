import fs from "node:fs/promises";
import path from "node:path";
import { runGit, type Git } from "@pinpointjs/line-map";
import { COMMENT_TEXT_CEILING, type Comment, type StatusChange } from "@pinpointjs/shared";
import { PinpointError, type ApiClient, type ListFilter } from "./api-client";
import { briefWithToday, keepOutOfGit, PICTURE_FILES, readSaved, refreshBriefs, writeComment, writeIndex } from "./comments-folder";

export type Context = { codeDir: string; project: string; client: ApiClient; git?: Git };

export async function projectOf(codeDir: string, given: string | undefined): Promise<string> {
  if (given) return given;
  const settings = await fs
    .readFile(path.join(codeDir, ".pinpoint", "build", "settings.json"), "utf8")
    .then((text) => JSON.parse(text) as { project?: unknown } | null)
    .catch(() => null);
  if (typeof settings?.project === "string" && settings.project) return settings.project;
  throw new PinpointError(`Which project? Give --project, or run this in the app's folder after starting it once with Pinpoint (no .pinpoint/build/settings.json in ${codeDir}).`);
}

export type PullResult = { fetched: string[]; unchanged: number; total: number; gitignore: "already" | "added" | "no-git" };

export async function pull({ codeDir, project, client, git = runGit }: Context, filter: ListFilter): Promise<PullResult> {
  const gitignore = await keepOutOfGit(codeDir, git);
  const listed = await client.listAll(project, filter);
  const fetched: string[] = [];
  for (const summary of listed) {
    const saved = await readSaved(codeDir, summary.number);
    if (saved && saved.updated_at === summary.updated_at) continue;
    await writeComment(codeDir, await client.comment(summary.number), (id) => client.picture(id), git);
    fetched.push(summary.number);
  }
  await refreshBriefs(codeDir, new Set(fetched), git);
  const total = await writeIndex(codeDir);
  return { fetched, unchanged: listed.length - fetched.length, total, gitignore };
}

export type PullOneResult = { number: string; pictures: string[]; total: number; gitignore: PullResult["gitignore"] };

export async function pullOne({ codeDir, client, git = runGit }: Context, number: string): Promise<PullOneResult> {
  const gitignore = await keepOutOfGit(codeDir, git);
  const c = await client.comment(number);
  await writeComment(codeDir, c, (id) => client.picture(id), git);
  const total = await writeIndex(codeDir);
  return { number: c.number, pictures: c.pictures.map((p) => PICTURE_FILES[p.kind]), total, gitignore };
}

async function afterAction({ codeDir, client, git = runGit }: Context, c: Comment): Promise<Comment> {
  if (await readSaved(codeDir, c.number)) {
    await writeComment(codeDir, c, (id) => client.picture(id), git);
    await writeIndex(codeDir);
  }
  return c;
}

export async function changeStatus(ctx: Context, number: string, change: StatusChange): Promise<Comment> {
  return afterAction(ctx, await ctx.client.changeStatus(number, change));
}

export async function reply(ctx: Context, number: string, text: string): Promise<Comment> {
  return afterAction(ctx, await ctx.client.reply(number, { text }));
}

export async function fullCommit(codeDir: string, given: string, git: Git = runGit): Promise<string> {
  const out = await git(codeDir, ["rev-parse", "--verify", "--quiet", `${given}^{commit}`]);
  if (!out) throw new PinpointError(`"${given}" is not a commit in this repository.`);
  return out.trim();
}

export type FixResult = { comment: Comment; uncommitted: boolean; outside: string[] };

export function commentFiles(c: Comment): Set<string> {
  const loc = c.code_location;
  return new Set([...loc.used_at, ...(loc.drawn_at ? [loc.drawn_at] : [])].map((p) => p.file.replace(/\\/g, "/")));
}

export function outsideFiles(changed: readonly string[], on: ReadonlySet<string>): string[] {
  if (on.size === 0) return [];
  return changed.filter((f) => !on.has(f));
}

const OUTSIDE_NAMED = 10;
export function outsideLine(outside: readonly string[]): string {
  return `Also changed, outside the comment's place: ${namedFiles(outside)}.`;
}

export function namedFiles(files: readonly string[]): string {
  const named = files.slice(0, OUTSIDE_NAMED).join(", ");
  return files.length > OUTSIDE_NAMED ? `${named} and ${files.length - OUTSIDE_NAMED} more` : named;
}

export async function fixed(ctx: Context, number: string, note: string, commit = "HEAD"): Promise<FixResult> {
  const git = ctx.git ?? runGit;
  const full = await fullCommit(ctx.codeDir, commit, git);
  const status = await git(ctx.codeDir, ["status", "--porcelain", "--untracked-files=no", "--", "."]);
  const changed = await git(ctx.codeDir, ["diff-tree", "--no-commit-id", "--name-only", "-r", "--relative", full]);
  const files = (changed ?? "").split(/\r?\n/).map((f) => f.trim()).filter(Boolean);
  const outside = files.length ? outsideFiles(files, commentFiles(await ctx.client.comment(number))) : [];
  const sent = outside.length ? `${note.trim()}\n\n${outsideLine(outside)}`.slice(0, COMMENT_TEXT_CEILING) : note;
  const comment = await afterAction(ctx, await ctx.client.fix(number, { commit: full, note: sent }));
  return { comment, uncommitted: Boolean(status && status.trim()), outside };
}

export async function brief(ctx: Context, number: string): Promise<string> {
  return briefWithToday(ctx.codeDir, await ctx.client.comment(number), ctx.git ?? runGit);
}
