// What each `pinpoint` command does (design.md 14.6, D-083). main.ts reads the command line and
// calls these; tests call them directly.
import fs from "node:fs/promises";
import path from "node:path";
import { runGit, type Git } from "@pinpointjs/line-map";
import { COMMENT_TEXT_CEILING, type Comment, type StatusChange } from "@pinpointjs/shared";
import { PinpointError, type ApiClient, type ListFilter } from "./api-client";
import { briefWithToday, keepOutOfGit, PICTURE_FILES, readSaved, refreshBriefs, writeComment, writeIndex } from "./comments-folder";

export type Context = { codeDir: string; project: string; client: ApiClient; git?: Git };

// The project: given, or the one the app's own Pinpoint settings name. withPinpoint writes them
// to .pinpoint/build/settings.json each time the app is built or started with Pinpoint.
export async function projectOf(codeDir: string, given: string | undefined): Promise<string> {
  if (given) return given;
  try {
    const settings = JSON.parse(await fs.readFile(path.join(codeDir, ".pinpoint", "build", "settings.json"), "utf8")) as { project?: unknown };
    if (typeof settings.project === "string" && settings.project) return settings.project;
  } catch {
    // not built or started with Pinpoint yet
  }
  throw new PinpointError(`Which project? Give --project, or run this in the app's folder after starting it once with Pinpoint (no .pinpoint/build/settings.json in ${codeDir}).`);
}

export type PullResult = { fetched: string[]; unchanged: number; total: number; gitignore: "already" | "added" | "no-git" };

// Copies the comments the filter lets through into the folder. Only comments new or changed since
// the last pull are fetched; every brief is made again, because today's code may have moved.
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

// One comment into the folder, fetched again whatever was saved, with its brief and pictures: what
// an agent asks for when it works on one comment and wants to see what the reviewer saw (M5 T-23,
// D-189). The index lists it with any pulled before.
export async function pullOne({ codeDir, client, git = runGit }: Context, number: string): Promise<PullOneResult> {
  const gitignore = await keepOutOfGit(codeDir, git);
  const c = await client.comment(number);
  await writeComment(codeDir, c, (id) => client.picture(id), git);
  const total = await writeIndex(codeDir);
  return { number: c.number, pictures: c.pictures.map((p) => PICTURE_FILES[p.kind]), total, gitignore };
}

// After an action, the comment's files are brought up to date if it was pulled before.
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

// The commit, in full, as this repository knows it ("HEAD", a short id, a branch).
export async function fullCommit(codeDir: string, given: string, git: Git = runGit): Promise<string> {
  const out = await git(codeDir, ["rev-parse", "--verify", "--quiet", `${given}^{commit}`]);
  if (!out) throw new PinpointError(`"${given}" is not a commit in this repository.`);
  return out.trim();
}

export type FixResult = { comment: Comment; uncommitted: boolean; outside: string[] };

// The files a comment is on: where its part is drawn and where it is used.
export function commentFiles(c: Comment): Set<string> {
  const loc = c.code_location;
  return new Set([...loc.used_at, ...(loc.drawn_at ? [loc.drawn_at] : [])].map((p) => p.file.replace(/\\/g, "/")));
}

// The files a commit changed that the comment is not on (D-220). Only when Pinpoint knows where the
// comment is; a comment with no places says nothing.
export function outsideFiles(changed: readonly string[], on: ReadonlySet<string>): string[] {
  if (on.size === 0) return [];
  return changed.filter((f) => !on.has(f));
}

const OUTSIDE_NAMED = 10;
// The line added to the fix note, so the developer and the reviewer see it too.
export function outsideLine(outside: readonly string[]): string {
  return `Also changed, outside the comment's place: ${namedFiles(outside)}.`;
}

// Ten files by name, then how many more: for the fix note and for the agent (D-223).
export function namedFiles(files: readonly string[]): string {
  const named = files.slice(0, OUTSIDE_NAMED).join(", ");
  return files.length > OUTSIDE_NAMED ? `${named} and ${files.length - OUTSIDE_NAMED} more` : named;
}

// Links the fixing commit. Says when the working copy has changes the commit does not hold, so
// nobody links a commit that is missing the fix, and when the commit changed files the comment is
// not on, in the note itself, so a developer checks why (D-220).
export async function fixed(ctx: Context, number: string, note: string, commit = "HEAD"): Promise<FixResult> {
  const git = ctx.git ?? runGit;
  const full = await fullCommit(ctx.codeDir, commit, git);
  const status = await git(ctx.codeDir, ["status", "--porcelain", "--untracked-files=no", "--", "."]);
  // Without --root, a repository's first commit lists nothing: it holds the whole code, not a fix (D-223).
  const changed = await git(ctx.codeDir, ["diff-tree", "--no-commit-id", "--name-only", "-r", "--relative", full]);
  const files = (changed ?? "").split(/\r?\n/).map((f) => f.trim()).filter(Boolean);
  const outside = files.length ? outsideFiles(files, commentFiles(await ctx.client.comment(number))) : [];
  const sent = outside.length ? `${note.trim()}\n\n${outsideLine(outside)}`.slice(0, COMMENT_TEXT_CEILING) : note;
  const comment = await afterAction(ctx, await ctx.client.fix(number, { commit: full, note: sent }));
  return { comment, uncommitted: Boolean(status && status.trim()), outside };
}

// One comment's brief with today's lines, without writing anything.
export async function brief(ctx: Context, number: string): Promise<string> {
  return briefWithToday(ctx.codeDir, await ctx.client.comment(number), ctx.git ?? runGit);
}
