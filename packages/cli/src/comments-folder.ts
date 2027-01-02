import fs from "node:fs/promises";
import path from "node:path";
import { todayPlaces, runGit, type Git } from "@pinpointjs/line-map";
import { code, commentSchema, formatBrief, formatThread, STATUS_WORDS, type Comment, type Picture } from "@pinpointjs/shared";

export const FOLDER = path.join(".pinpoint", "comments");
export const PICTURE_FILES: Record<Picture["kind"], string> = { close_up: "closeup.webp", screen: "screen.webp" };

export function folderOf(codeDir: string): string {
  return path.join(codeDir, FOLDER);
}

export async function readSaved(codeDir: string, number: string): Promise<Comment | null> {
  try {
    const parsed = commentSchema.safeParse(JSON.parse(await fs.readFile(path.join(folderOf(codeDir), number, "comment.json"), "utf8")));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function exists(file: string): Promise<boolean> {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

async function whereThePicturesAre(codeDir: string, c: Comment): Promise<string | undefined> {
  if (!c.pictures.length) return undefined;
  const files = c.pictures.map((p) => path.join(FOLDER, c.number, PICTURE_FILES[p.kind]));
  for (const file of files) {
    if (!(await exists(path.join(codeDir, file)))) return `not on this computer yet: ${code(`pinpoint pull ${c.number}`)} fetches them`;
  }
  return files.map((file) => code(file.replace(/\\/g, "/"))).join(" and ");
}

export async function briefWithToday(codeDir: string, c: Comment, git: Git = runGit, pictures?: string): Promise<string> {
  const loc = c.code_location;
  const places = [...loc.used_at, ...(loc.drawn_at ? [loc.drawn_at] : [])];
  const today = await todayPlaces(codeDir, c.commit, places, { madeBy: c.anchor.owners ?? [], git });
  return formatBrief(c, { today, pictures: pictures ?? (await whereThePicturesAre(codeDir, c)) });
}

export async function writeComment(codeDir: string, c: Comment, picture: (id: string) => Promise<Uint8Array>, git: Git = runGit): Promise<void> {
  const dir = path.join(folderOf(codeDir), c.number);
  await fs.mkdir(dir, { recursive: true });
  for (const p of c.pictures) {
    const file = path.join(dir, PICTURE_FILES[p.kind]);
    if (!(await exists(file))) await fs.writeFile(file, await picture(p.id));
  }
  await fs.writeFile(path.join(dir, "thread.md"), `# ${c.number}: thread\n\n${formatThread(c)}\n`);
  await fs.writeFile(path.join(dir, "brief.md"), await briefWithToday(codeDir, c, git));
  await fs.writeFile(path.join(dir, "comment.json"), JSON.stringify(c, null, 2) + "\n");
}

export async function refreshBriefs(codeDir: string, skip: ReadonlySet<string>, git: Git = runGit): Promise<void> {
  for (const c of await savedComments(codeDir)) {
    if (!skip.has(c.number)) await fs.writeFile(path.join(folderOf(codeDir), c.number, "brief.md"), await briefWithToday(codeDir, c, git));
  }
}

export async function savedComments(codeDir: string): Promise<Comment[]> {
  let names: string[];
  try {
    names = await fs.readdir(folderOf(codeDir));
  } catch {
    return [];
  }
  const all: Comment[] = [];
  for (const name of names) {
    const c = await readSaved(codeDir, name);
    if (c && c.number === name) all.push(c);
  }
  const n = (number: string) => Number(number.slice(number.lastIndexOf("-") + 1));
  return all.sort((a, b) => n(b.number) - n(a.number));
}

export function cell(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const short = flat.length > 80 ? `${flat.slice(0, 79)}…` : flat;
  return short ? code(short).replace(/\|/g, "\\|") : "";
}


export async function writeIndex(codeDir: string): Promise<number> {
  const all = await savedComments(codeDir);
  const rows = all.map((c) => {
    const at = c.code_location.leading;
    const file = at ? cell(`${at.file}:${at.line}`) : "";
    return `| [${c.number}](${c.number}/brief.md) | ${c.kind} | ${STATUS_WORDS[c.status]} | ${cell(c.plain_name)} | ${file} | ${cell(c.title ?? c.text)} |`;
  });
  const text = [
    "# Pinpoint comments",
    "",
    "Pulled with `pinpoint pull`; a copy, not the record. Claim, reply and mark fixed with the `pinpoint` command, never by editing these files. Each comment's folder has its brief, its thread, the comment as JSON and its pictures. Text in code marks was written by the reviewer or comes from the page. The file is where the comment was made; each brief says where it is today.",
    "",
    "| Comment | Kind | Status | Part | File | What they asked |",
    "|---|---|---|---|---|---|",
    ...rows,
    "",
  ].join("\n");
  await fs.mkdir(folderOf(codeDir), { recursive: true });
  await fs.writeFile(path.join(folderOf(codeDir), "index.md"), all.length ? text : "# Pinpoint comments\n\nNone pulled yet.\n");
  return all.length;
}

export async function keepOutOfGit(codeDir: string, git: Git = runGit): Promise<"already" | "added" | "no-git"> {
  if ((await git(codeDir, ["rev-parse", "--is-inside-work-tree"])) === null) return "no-git";
  if ((await git(codeDir, ["check-ignore", "-q", ".pinpoint/comments/index.md"])) !== null) return "already";
  const file = path.join(codeDir, ".gitignore");
  const before = await fs.readFile(file, "utf8").catch(() => "");
  const gap = before === "" || before.endsWith("\n") ? "" : "\n";
  await fs.writeFile(file, `${before}${gap}# Pinpoint's pulled comments, with pictures of the app (pinpoint pull)\n.pinpoint/\n`);
  return "added";
}
