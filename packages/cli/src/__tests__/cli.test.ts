// The pinpoint command against a real server (in this process, on a fresh database) and a real
// git folder holding the app's code (design.md 14.6, D-083).
import { execFileSync, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { commentSchema, uploadTicketSchema, type Comment, type NewComment } from "@pinpointjs/shared";
import { exampleAnchor, exampleNewComment } from "@pinpointjs/shared/testing";
import { makeApp, seedProjects, type PinpointApp } from "@pinpointjs/server";
import { freshPictures, freshStore, type PicturesUnderTest, type StoreUnderTest } from "@pinpointjs/server/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ApiClient, PinpointError } from "../api-client";
import { brief, changeStatus, fixed, outsideFiles, outsideLine, projectOf, pull, pullOne, reply, type Context } from "../commands";
import { run } from "../main";

const SERVER = "http://localhost:3475";
let db: StoreUnderTest;
let app: PinpointApp;
let pictureDir: string;
let pics: PicturesUnderTest;
const made: string[] = [];

beforeAll(async () => {
  db = await freshStore();
  await seedProjects(db.store);
  await db.store.saveProject({ key: "other", name: "Other", allowedOrigins: [], sharedFolders: ["src/components"] });
  const author = await db.store.savePerson("reviewer@localhost", "Local reviewer");
  const agent = await db.store.savePerson("agent@localhost", "Agent");
  pictureDir = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-cli-pictures-"));
  pics = await freshPictures();
  app = makeApp({ store: db.store, pictures: pics.storage, secret: crypto.randomBytes(32), publicUrl: SERVER, widgetDir: pictureDir, author, agent });
});

afterAll(async () => {
  await pics?.drop();
  await db?.drop();
  for (const dir of [pictureDir, ...made]) if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

const fetcher = async (url: string, init?: RequestInit) => app.request(url, init);
const client = (asAgent = false) => new ApiClient({ server: SERVER, asAgent, fetch: fetcher });

// A comment on the server, made the way the widget makes one, with both pictures.
async function comment(project: string, overrides: Partial<NewComment> = {}): Promise<Comment> {
  const send = (pathname: string, body: unknown) => app.request(pathname, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const made = commentSchema.parse(await (await send(`/api/projects/${project}/comments`, exampleNewComment({ client_id: crypto.randomUUID(), ...overrides }))).json());
  for (const kind of ["close_up", "screen"] as const) {
    const bytes = new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBP"), ...Buffer.from(kind)]);
    const ticket = uploadTicketSchema.parse(await (await send("/api/uploads", { comment: made.number, kind, width: 10, height: 10, bytes: bytes.length, mixed: false, content_type: "image/webp" })).json());
    const put = await app.request(new URL(ticket.upload_url).pathname, { method: "PUT", body: bytes });
    expect(put.status).toBe(201);
  }
  return made;
}

// The app's code in a git folder: the example comment's places, each moved down two lines since.
function appFolder(project: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-cli-app-"));
  made.push(dir);
  const write = (file: string, lines: string[]) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), lines.join("\n") + "\n");
  };
  const at = (line: number, text: string) => [...Array.from({ length: line - 1 }, (_, i) => `// line ${i + 1}`), text];
  write("src/components/figure-card.tsx", ["// moved", "// down", ...at(14, "      <p>{value}</p>")]);
  write("src/dashboard/components/sales-figures.tsx", ["// moved", "// down", ...at(22, "        <FigureCard label=\"Revenue\" />")]);
  write("src/app/page.tsx", at(9, "    <SalesFigures />"));
  write(".pinpoint/build/settings.json", [JSON.stringify({ project })]);
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@localhost", "-c", "commit.gpgsign=false", ...args], { cwd: dir, encoding: "utf8" }).trim();
  git("init", "-q");
  write(".gitignore", ["node_modules/"]);
  git("add", "-A");
  git("commit", "-q", "-m", "app");
  return { dir, write, git, ctx: (asAgent = false): Context => ({ codeDir: dir, project, client: client(asAgent) }) };
}

const read = (dir: string, ...parts: string[]) => fs.readFileSync(path.join(dir, ".pinpoint", "comments", ...parts), "utf8");

describe("pinpoint pull", () => {
  // Each test pulls its own project's comments, so tests do not see each other's.
  let project: string;
  beforeEach(async () => {
    project = `p${crypto.randomBytes(4).toString("hex")}`;
    await db.store.saveProject({ key: project, name: project, allowedOrigins: [], sharedFolders: ["src/components"] });
  });

  it("writes the folder: an index, and per comment its brief, thread, JSON and pictures", async () => {
    const a = await comment(project, { text: "Show refunds | too" });
    const b = await comment(project, { kind: "bug", text: "Wrong total" });
    const folder = appFolder(project);
    const result = await pull(folder.ctx(), {});
    expect(result).toMatchObject({ unchanged: 0, total: 2, gitignore: "added" });
    expect(result.fetched.sort()).toEqual([a.number, b.number].sort());

    const files = fs.readdirSync(path.join(folder.dir, ".pinpoint", "comments", a.number)).sort();
    expect(files).toEqual(["brief.md", "closeup.webp", "comment.json", "screen.webp", "thread.md"]);
    expect(fs.readFileSync(path.join(folder.dir, ".pinpoint", "comments", a.number, "screen.webp"), "latin1")).toContain("screen");
    expect(commentSchema.parse(JSON.parse(read(folder.dir, a.number, "comment.json"))).text).toBe("Show refunds | too");

    const index = read(folder.dir, "index.md");
    expect(index.indexOf(b.number)).toBeLessThan(index.indexOf(a.number)); // newest first
    expect(index).toContain(`| [${a.number}](${a.number}/brief.md) | change | open | \`Text: $12,480\` | \`src/dashboard/components/sales-figures.tsx:22\` | \`Show refunds \\| too\` |`);
    expect(read(folder.dir, a.number, "thread.md")).toBe(`# ${a.number}: thread\n\nNo replies yet.\n`);
  });

  it("the brief says where each place is in today's code, and where the pictures are", async () => {
    const a = await comment(project, { anchor: exampleAnchor({ owners: ["FigureCard", "SalesFigures", "DashboardPage"] }) });
    const bare = await comment(project);
    const folder = appFolder(project);
    await pull(folder.ctx(), {});
    const brief = read(folder.dir, a.number, "brief.md");
    expect(brief).toContain("- Used at: `src/dashboard/components/sales-figures.tsx:22` (today: line 24)");
    expect(brief).toContain("- Inside: `src/app/page.tsx:9` (today: line 9)");
    // Without "Made by", a place with no tag of its own cannot be checked, and the commit is not
    // in this repository: nothing is guessed.
    expect(read(folder.dir, bare.number, "brief.md")).toContain("- Used at: `src/dashboard/components/sales-figures.tsx:22`\n");
    expect(brief).toContain("- Drawn at: `src/components/figure-card.tsx:14` (`<p>`; shared folder; today: line 16)");
    // Named from the app's folder, so the words also make sense printed in a terminal (D-085).
    expect(brief).toContain(`Pictures: close-up, whole screen (\`.pinpoint/comments/${a.number}/closeup.webp\` and \`.pinpoint/comments/${a.number}/screen.webp\`).`);
  });

  it("the brief command says when the pictures are not on this computer yet, and where they are once pulled", async () => {
    const c = await comment(project);
    const folder = appFolder(project);
    expect(await brief(folder.ctx(), c.number)).toContain(`Pictures: close-up, whole screen (not on this computer yet: \`pinpoint pull ${c.number}\` fetches them).`);
    await pull(folder.ctx(), {});
    expect(await brief(folder.ctx(), c.number)).toContain(`(\`.pinpoint/comments/${c.number}/closeup.webp\` and \`.pinpoint/comments/${c.number}/screen.webp\`).`);
    // One picture gone counts as not there.
    fs.rmSync(path.join(folder.dir, ".pinpoint", "comments", c.number, "screen.webp"));
    expect(await brief(folder.ctx(), c.number)).toContain(`(not on this computer yet: \`pinpoint pull ${c.number}\` fetches them).`);
  });

  it("pull NUMBER fetches that one comment with its brief and pictures, again each time, and lists it in the index (D-189)", async () => {
    const c = await comment(project);
    const other = await comment(project);
    const folder = appFolder(project);
    const one = await pullOne(folder.ctx(), c.number);
    expect(one).toEqual({ number: c.number, pictures: ["closeup.webp", "screen.webp"], total: 1, gitignore: "added" });
    for (const file of ["brief.md", "thread.md", "comment.json", "closeup.webp", "screen.webp"]) expect(fs.existsSync(path.join(folder.dir, ".pinpoint", "comments", c.number, file))).toBe(true);
    expect(fs.existsSync(path.join(folder.dir, ".pinpoint", "comments", other.number))).toBe(false);
    expect(read(folder.dir, "index.md")).toContain(c.number);
    expect(read(folder.dir, c.number, "brief.md")).toContain(`(\`.pinpoint/comments/${c.number}/closeup.webp\` and \`.pinpoint/comments/${c.number}/screen.webp\`)`);
    // Asked for again, it is fetched again: a reply since shows.
    await reply(folder.ctx(), c.number, "Looking at it");
    fs.writeFileSync(path.join(folder.dir, ".pinpoint", "comments", c.number, "thread.md"), "old");
    await pullOne(folder.ctx(), c.number);
    expect(read(folder.dir, c.number, "thread.md")).toContain("Looking at it");
  });

  it("keeps .pinpoint/ out of git once, and leaves a .gitignore that already does alone", async () => {
    await comment(project);
    const folder = appFolder(project);
    await pull(folder.ctx(), {});
    expect(fs.readFileSync(path.join(folder.dir, ".gitignore"), "utf8")).toBe("node_modules/\n# Pinpoint's pulled comments, with pictures of the app (pinpoint pull)\n.pinpoint/\n");
    expect(folder.git("status", "--porcelain")).toBe("M .gitignore");
    expect((await pull(folder.ctx(), {})).gitignore).toBe("already");
  });

  it("a second pull fetches only what changed, and still makes every brief again for today's code", async () => {
    const a = await comment(project);
    const b = await comment(project);
    const folder = appFolder(project);
    await pull(folder.ctx(), {});
    expect(await pull(folder.ctx(), {})).toMatchObject({ fetched: [], unchanged: 2 });

    await client().reply(b.number, { text: "Which month?" });
    folder.write("src/components/figure-card.tsx", ["// one more", "// moved", "// down", ...Array.from({ length: 13 }, (_, i) => `// line ${i + 1}`), "      <p>{value}</p>"]);
    const again = await pull(folder.ctx(), {});
    expect(again).toMatchObject({ fetched: [b.number], unchanged: 1 });
    expect(read(folder.dir, b.number, "thread.md")).toContain("Local reviewer replied:");
    expect(read(folder.dir, a.number, "brief.md")).toContain("figure-card.tsx:14` (`<p>`; shared folder; today: line 17)"); // not fetched, brief made again
  });

  it("takes the list's filters", async () => {
    await comment(project);
    const bug = await comment(project, { kind: "bug" });
    const folder = appFolder(project);
    expect((await pull(folder.ctx(), { kind: "bug" })).fetched).toEqual([bug.number]);
    // --mine: only what whoever pulls has claimed (D-086).
    await client(true).changeStatus(bug.number, { action: "claim" });
    expect((await pull(appFolder(project).ctx(true), { mine: "true" })).fetched).toEqual([bug.number]);
    expect((await pull(appFolder(project).ctx(), { mine: "true" })).fetched).toEqual([]);
  });

  it("with nothing to pull, says so in the index", async () => {
    const folder = appFolder(project);
    expect(await pull(folder.ctx(), {})).toMatchObject({ total: 0 });
    expect(read(folder.dir, "index.md")).toBe("# Pinpoint comments\n\nNone pulled yet.\n");
  });
});

describe("acting on a comment", () => {
  it("claim, reply and fixed go to the server, and bring the pulled files up to date", async () => {
    const c = await comment("other");
    const folder = appFolder("other");
    await pull(folder.ctx(), {});
    await changeStatus(folder.ctx(true), c.number, { action: "claim" });
    expect(commentSchema.parse(JSON.parse(read(folder.dir, c.number, "comment.json"))).claimed_by).toEqual({ name: "Agent" });
    expect(read(folder.dir, "index.md")).toContain(`| [${c.number}](${c.number}/brief.md) | change | in progress |`);
    await reply(folder.ctx(true), c.number, "Done soon.");
    expect(read(folder.dir, c.number, "thread.md")).toContain("Agent replied:\n\n  > Done soon.");

    folder.write("src/app/page.tsx", ["// fixed"]);
    const { comment: done, uncommitted } = await fixed(folder.ctx(true), c.number, "Shown after refunds.");
    expect(uncommitted).toBe(true);
    expect(done.fix_commit).toBe(folder.git("rev-parse", "HEAD"));
    expect(read(folder.dir, c.number, "brief.md")).toContain(`Fixed in \`${done.fix_commit!.slice(0, 7)}\`.`);
  });

  it("a fix needs a commit this repository has, and a clean folder gives no warning", async () => {
    const c = await comment("other");
    const folder = appFolder("other");
    await changeStatus(folder.ctx(), c.number, { action: "claim" });
    await expect(fixed(folder.ctx(), c.number, "Done", "nope")).rejects.toThrow('"nope" is not a commit in this repository.');
    expect((await fixed(folder.ctx(), c.number, "Done")).uncommitted).toBe(false);
  });

  // Stay in the comment's files (D-220).
  it("names the files a fix changed that the comment is not on, and says nothing for a comment with no places", () => {
    const on = new Set(["src/components/figure-card.tsx"]);
    expect(outsideFiles(["src/components/figure-card.tsx", "package.json"], on)).toEqual(["package.json"]);
    expect(outsideFiles(["src/components/figure-card.tsx"], on)).toEqual([]);
    expect(outsideFiles(["package.json"], new Set())).toEqual([]);
    expect(outsideLine(["a.ts", "b.ts"])).toBe("Also changed, outside the comment's place: a.ts, b.ts.");
    const many = Array.from({ length: 12 }, (_, i) => `f${i}.ts`);
    expect(outsideLine(many)).toBe(`Also changed, outside the comment's place: ${many.slice(0, 10).join(", ")} and 2 more.`);
  });

  it("the server's reason for a refusal is what the person sees", async () => {
    const c = await comment("other");
    const folder = appFolder("other");
    const refused = fixed(folder.ctx(), c.number, "Done");
    await expect(refused).rejects.toBeInstanceOf(PinpointError);
    await expect(refused).rejects.toThrow(`${c.number} is open, so it cannot be marked fixed. Claim it first.`);
  });

  it("an action on a comment never pulled writes nothing", async () => {
    const c = await comment("other");
    const folder = appFolder("other");
    await changeStatus(folder.ctx(), c.number, { action: "claim" });
    expect(fs.existsSync(path.join(folder.dir, ".pinpoint", "comments"))).toBe(false);
  });
});

describe("finding the project and the server", () => {
  it("the project comes from the app's Pinpoint settings, unless given", async () => {
    const folder = appFolder("other");
    expect(await projectOf(folder.dir, undefined)).toBe("other");
    expect(await projectOf(folder.dir, "given")).toBe("given");
    await expect(projectOf(os.tmpdir(), undefined)).rejects.toThrow(/Which project\? Give --project/);
  });

  it("a server that cannot be reached is said plainly", async () => {
    const down = new ApiClient({ server: "http://127.0.0.1:9", asAgent: false, fetch: () => Promise.reject(new Error("connect ECONNREFUSED")) });
    await expect(down.comment("SAMPLE-1")).rejects.toThrow('Cannot reach the Pinpoint server at http://127.0.0.1:9 (connect ECONNREFUSED). Is it running? Start it with "npm run start -w @pinpointjs/server".');
  });
});

describe("the command line", () => {
  const text = () => {
    let out = "";
    return { print: (s: string) => (out += s), get: () => out };
  };

  it("pull and claim say what they did, finding the project in the app's settings", async () => {
    const project = `p${crypto.randomBytes(4).toString("hex")}`;
    await db.store.saveProject({ key: project, name: project, allowedOrigins: [], sharedFolders: [] });
    const c = await comment(project);
    const folder = appFolder(project);
    const out = text();
    expect(await run(["pull"], { env: {}, cwd: folder.dir, print: out.print, fetch: fetcher })).toBe(0);
    expect(await run(["pull"], { env: {}, cwd: folder.dir, print: out.print, fetch: fetcher })).toBe(0);
    expect(await run(["claim", c.number.toLowerCase(), "--agent"], { env: {}, cwd: folder.dir, print: out.print, fetch: fetcher })).toBe(0);
    expect(out.get()).toBe(
      "Added .pinpoint/ to .gitignore: the folder holds pictures of the app.\n" +
        "1 new or changed, 0 unchanged; 1 in .pinpoint/comments/. Start with index.md.\n" +
        "0 new or changed, 1 unchanged; 1 in .pinpoint/comments/. Start with index.md.\n" +
        `${c.number} is yours: in progress.\n`,
    );
    const one = text();
    expect(await run(["pull", c.number.toLowerCase()], { env: {}, cwd: folder.dir, print: one.print, fetch: fetcher })).toBe(0);
    expect(one.get()).toBe(`${c.number} is in .pinpoint/comments/${c.number}/: brief.md, thread.md, and its pictures closeup.webp and screen.webp.\n`);
    await expect(run(["pull", c.number, "--kind", "bug"], { env: {}, cwd: folder.dir, print: one.print, fetch: fetcher })).rejects.toThrow(`"pinpoint pull ${c.number}" pulls that one comment; leave out the filters, which choose among many.`);
  });

  it("a server that is not there is said plainly", async () => {
    const out = text();
    await expect(run(["pull", "--server", "http://127.0.0.1:9", "--project", "other"], { env: {}, cwd: os.tmpdir(), print: out.print, fetch: () => Promise.reject(new Error("refused")) })).rejects.toThrow(
      "Cannot reach the Pinpoint server at http://127.0.0.1:9 (refused).",
    );
  });

  it("help, and commands that need more", async () => {
    const out = text();
    const at = { env: { PINPOINT_PROJECT: "other" }, cwd: os.tmpdir(), print: out.print, fetch: fetcher };
    expect(await run(["--help"], at)).toBe(0);
    expect(out.get()).toContain("pinpoint fixed NUMBER");
    expect(await run([], at)).toBe(1);
    await expect(run(["claim"], at)).rejects.toThrow('"pinpoint claim" needs a comment number, such as SAMPLE-12.');
    await expect(run(["reply", "SAMPLE-1"], at)).rejects.toThrow('"pinpoint reply" needs the reply, in quotes after the number.');
    await expect(run(["fly"], at)).rejects.toThrow('There is no "pinpoint fly".');
  });
});

describe("text from outside in the index", () => {
  it("a part name with a pipe or a line break cannot break the table", async () => {
    const project = `p${crypto.randomBytes(4).toString("hex")}`;
    await db.store.saveProject({ key: project, name: project, allowedOrigins: [], sharedFolders: [] });
    await comment(project, { plain_name: "Text: a | b\n| c", anchor: exampleAnchor() });
    const folder = appFolder(project);
    await pull(folder.ctx(), {});
    const row = read(folder.dir, "index.md").split("\n").find((line) => line.startsWith("| ["))!;
    expect(row).toContain("`Text: a \\| b \\| c`");
    expect(row.split(/(?<!\\)\|/).length).toBe(8); // six cells between seven unescaped pipes
  });
});

describe("on a team server, with a key (M3 step 4)", () => {
  it("sends PINPOINT_KEY, and what it does shows as its person's agent", async () => {
    const team = makeApp({ mode: "team", store: db.store, pictures: pics.storage, secret: crypto.randomBytes(32), publicUrl: SERVER, widgetDir: pictureDir, author: await db.store.savePerson("reviewer@localhost", "Local reviewer"), agent: await db.store.savePerson("agent@localhost", "Agent") });
    const teamFetch = async (url: string, init?: RequestInit) => team.request(url, init);
    const owner = await db.store.createFirstOwner({ email: "kim@example.com", name: "Kim Owner", passwordHash: "hash" });
    if (!("person" in owner)) throw new Error("no owner");
    const token = `ppk_${crypto.randomBytes(32).toString("base64url")}`;
    const made = await db.store.createKey({ projectKey: "other", personId: owner.person.id, roleName: "Agent", name: "Test agent", hint: token.slice(0, 8), tokenHash: crypto.createHash("sha256").update(token).digest("hex"), endsAt: null, by: owner.person.id });
    expect(typeof made).toBe("object");
    const c = await comment("other");
    const out = { text: "", print(s: string) { this.text += s; } };
    const at = { cwd: os.tmpdir(), print: (s: string) => out.print(s), fetch: teamFetch };
    await expect(run(["claim", c.number], { ...at, env: { PINPOINT_PROJECT: "other" } })).rejects.toThrow("Sign in to Pinpoint first.");
    expect(await run(["claim", c.number], { ...at, env: { PINPOINT_PROJECT: "other", PINPOINT_KEY: token } })).toBe(0);
    const now = commentSchema.parse(await (await app.request(`/api/comments/${c.number}`)).json());
    expect(now.claimed_by).toEqual({ name: "Kim's agent" });
    expect(now.thread.at(-1)?.by).toEqual({ name: "Kim's agent" });
  });
});

describe("uploading a review build (M3 step 7)", () => {
  // A build's folder as pinpoint-build writes it: the manifest, and each piece's text under its
  // fingerprint in the store.
  function buildFolder(commit: string | null, salt: string) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-cli-build-"));
    made.push(dir);
    const store = path.join(dir, ".pinpoint", "build", "store");
    fs.mkdirSync(store, { recursive: true });
    const pieces = [
      { file: "src/components/figure-card.tsx", code: "h2k8w1q0", elements: [{ line: 14, col: 6, tag: "p", kind: "drawn", component: "FigureCard" }], noRoot: [salt] },
      { file: "src/app/page.tsx", code: "9fz0c3m7", elements: [{ line: 9, col: 4, tag: "FigureCard", kind: "usage", component: "DashboardPage" }], noRoot: [salt] },
    ];
    const files: Record<string, { file: string; piece: string }> = {};
    for (const piece of pieces) {
      const text = JSON.stringify(piece);
      const fingerprint = crypto.createHash("sha256").update(text).digest("hex");
      fs.writeFileSync(path.join(store, `${fingerprint}.json`), text);
      files[piece.code] = { file: piece.file, piece: fingerprint };
    }
    const manifest = { project: "sample", commit, changed: false, created_at: "2026-12-23T09:00:00.000Z", shared_folders: ["src/components"], files };
    fs.writeFileSync(path.join(dir, ".pinpoint", "build", "manifest.json"), JSON.stringify(manifest, null, 2));
    return dir;
  }
  const upload = (dir: string, out: string[]) => run(["upload-build"], { env: {}, cwd: dir, print: (t) => out.push(t), fetch: fetcher });

  it("sends the list, then only the pieces the server lacks, and places a comment made on the build", async () => {
    const commit = crypto.randomBytes(20).toString("hex");
    const early = await comment("sample", { commit, environment: "demo", anchor: exampleAnchor({ pp_id: "h2k8w1q00", usage_chain: ["9fz0c3m70"] }), tag: "p" });
    expect(early.code_location.source).toBe("none");
    const dir = buildFolder(commit, crypto.randomUUID());
    const out: string[] = [];
    expect(await upload(dir, out)).toBe(0);
    expect(out).toEqual([
      `Uploaded the build of ${commit.slice(0, 7)} to sample: 2 files, 2 new pieces, none already on the server.\n`,
      "1 comment made on it now has its places in the code.\n",
    ]);
    expect(await brief({ codeDir: dir, project: "sample", client: client() }, early.number)).toContain("- Used at: `src/app/page.tsx:9`");
    // Sent again, nothing new goes.
    out.length = 0;
    expect(await upload(dir, out)).toBe(0);
    expect(out).toEqual([`Uploaded the build of ${commit.slice(0, 7)} to sample: 2 files, 0 new pieces, the rest already on the server.\n`]);
  });

  it("says what to do when there is no build, or the build has no commit", async () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-cli-nobuild-"));
    made.push(empty);
    await expect(upload(empty, [])).rejects.toThrow(/^There is no review build in .*\.pinpoint\/build\. Build the app with "pinpoint-build next build" first, then upload it\.$/);
    await expect(upload(buildFolder(null, "x"), [])).rejects.toThrow(/^This build has no commit/);
  });
});

describe("the git hook: Fixes in a commit message (M3 step 6, D-113)", () => {
  const BIN = path.resolve(__dirname, "../../bin/pinpoint.mjs");
  const hookOf = (dir: string) => path.join(dir, ".git", "hooks", "post-commit");
  let project: string;
  beforeEach(async () => {
    project = `hook${crypto.randomBytes(3).toString("hex")}`;
    await db.store.saveProject({ key: project, name: "Hook test", allowedOrigins: [], sharedFolders: [] });
  });

  it("install adds its lines and keeps the hook's other lines; again, it renews them; remove takes only them out", async () => {
    const { dir } = appFolder(project);
    fs.writeFileSync(hookOf(dir), "#!/bin/sh\necho other tool\n");
    const out: string[] = [];
    const at = { cwd: dir, print: (s: string) => void out.push(s), env: { PINPOINT_SERVER: "http://127.0.0.1:9" } };
    expect(await run(["hook", "install"], at)).toBe(0);
    expect(out.join("")).toMatch(/^Added Pinpoint's lines in .*post-commit\.\nFrom now on, a commit whose message says "Fixes HOOK.*-12" links that commit/);
    const first = fs.readFileSync(hookOf(dir), "utf8");
    expect(first.startsWith("#!/bin/sh\necho other tool\n# >>> pinpoint " + project + "\n")).toBe(true);
    expect(first).toContain(`hook run --dir '${dir.replace(/\\/g, "/")}' --project '${project}' --server 'http://127.0.0.1:9' || true\n# <<< pinpoint ${project}\n`);
    expect(await run(["hook", "install"], at)).toBe(0);
    expect(out.join("")).toContain("Renewed Pinpoint's lines");
    expect(fs.readFileSync(hookOf(dir), "utf8")).toBe(first);
    expect(await run(["hook", "remove"], at)).toBe(0);
    expect(fs.readFileSync(hookOf(dir), "utf8")).toBe("#!/bin/sh\necho other tool\n");
    expect(await run(["hook", "remove"], at)).toBe(0);
    expect(out.at(-1)).toMatch(/^There were no Pinpoint lines for this project in /);
  });

  it("remove takes the file away when only its lines were in it", async () => {
    const { dir } = appFolder(project);
    const at = { cwd: dir, print: () => {}, env: {} };
    await run(["hook", "install"], at);
    expect(fs.existsSync(hookOf(dir))).toBe(true);
    await run(["hook", "remove"], at);
    expect(fs.existsSync(hookOf(dir))).toBe(false);
  });

  it("run sends the last commit when its message names a comment, and says what the server did", async () => {
    const c = await comment(project);
    const { dir, write, git } = appFolder(project);
    write("src/app/page.tsx", ["// changed"]);
    git("commit", "-q", "-am", `Totals count refunds\n\nFixes ${c.number}`);
    const sha = git("rev-parse", "HEAD");
    const out: string[] = [];
    expect(await run(["hook", "run"], { cwd: dir, print: (s) => void out.push(s), fetch: fetcher, env: {} })).toBe(0);
    // The server it spoke to is named, so a terminal pointing at an old one shows it (D-118).
    expect(out).toEqual([`Pinpoint at http://127.0.0.1:3475: ${c.number} is fixed in ${sha.slice(0, 7)}.\n`]);
    const now = commentSchema.parse(await (await app.request(`/api/comments/${c.number}`)).json());
    expect([now.status, now.fix_commit]).toEqual(["fixed", sha]);
  });

  it("run sends no message naming none of this project's comments, only the files, for the reminder", async () => {
    const { dir, write, git } = appFolder(project);
    write("src/app/page.tsx", ["// changed"]);
    git("commit", "-q", "-am", "Read files as UTF-8\n\nFixes OTHER-3, see ISO-8601");
    const asked: string[] = [];
    const counting = async (url: string, init?: RequestInit) => (asked.push(`${new URL(url).pathname} ${String(init?.body ?? "")}`), fetcher(url, init));
    const out: string[] = [];
    expect(await run(["hook", "run"], { cwd: dir, print: (s) => void out.push(s), fetch: counting, env: {} })).toBe(0);
    // The message never leaves the computer; the changed file's name does, and no comment waits there.
    expect(asked).toEqual([`/api/projects/${project}/waiting-comments {"files":["src/app/page.tsx"]}`]);
    expect(out).toEqual([]);
  });

  it("run reminds of comments waiting for a fix in the files the commit changed, less those it names (D-123)", async () => {
    const first = await comment(project);
    const second = await comment(project);
    const { dir, write, git } = appFolder(project);
    const own = first.code_location.leading!.file;
    const said = async () => {
      const out: string[] = [];
      expect(await run(["hook", "run"], { cwd: dir, print: (s) => void out.push(s.trimEnd()), fetch: fetcher, env: {} })).toBe(0);
      return out;
    };
    const nameOf = (c: typeof first) => (c.title ?? c.plain_name ? ` "${c.title ?? c.plain_name}"` : "");
    write(own, ["// tidied"]);
    git("commit", "-q", "-am", "Tidy the card");
    expect(await said()).toEqual([
      "Pinpoint at http://127.0.0.1:3475: this commit changes files that 2 comments waiting for a fix point to:",
      `  ${first.number}${nameOf(first)}, open, in ${own}`,
      `  ${second.number}${nameOf(second)}, open, in ${own}`,
      `If it fixes one, add "Fixes ${first.number}" to its message with: git commit --amend`,
    ]);
    // Naming one leaves it out of the reminder; the other is still said.
    write(own, ["// again"]);
    git("commit", "-q", "-am", `Card spacing, see ${first.number}`);
    const after = await said();
    expect(after[0]).toMatch(new RegExp(`^Pinpoint at http://127\\.0\\.0\\.1:3475: ${first.number}: mentioned in [0-9a-f]{7}\\.$`));
    expect(after.slice(1)).toEqual([
      "Pinpoint at http://127.0.0.1:3475: this commit changes files that a comment waiting for a fix points to:",
      `  ${second.number}${nameOf(second)}, open, in ${own}`,
      `If it fixes one, add "Fixes ${second.number}" to its message with: git commit --amend`,
    ]);
    // Nothing waits in a file no comment points to.
    write("notes.md", ["# notes"]);
    git("add", "notes.md");
    git("commit", "-q", "-m", "Notes");
    expect(await said()).toEqual([]);
  });

  it("run reads the changed files from the app's own folder when the repository holds more (D-123)", async () => {
    const waiting = await comment(project);
    const own = waiting.code_location.leading!.file;
    // The repository's root holds the app in apps/shop, as a repository with several apps does.
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-cli-repo-"));
    made.push(root);
    const dir = path.join(root, "apps", "shop");
    const put = (file: string, text: string) => (fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }), fs.writeFileSync(path.join(dir, file), text));
    put(".pinpoint/build/settings.json", JSON.stringify({ project }));
    put(own, "// first\n");
    const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@localhost", "-c", "commit.gpgsign=false", ...args], { cwd: root, encoding: "utf8" }).trim();
    git("init", "-q");
    git("add", "-A");
    git("commit", "-q", "-m", "app");
    put(own, "// second\n");
    git("commit", "-q", "-am", "Card");
    const out: string[] = [];
    expect(await run(["hook", "run"], { cwd: dir, print: (s) => void out.push(s.trimEnd()), fetch: fetcher, env: {} })).toBe(0);
    expect(out[1]).toContain(`${waiting.number}`);
    expect(out[1]).toMatch(new RegExp(`in ${own.replace(/[.]/g, "\\.")}$`));
  });

  it("run says nothing when the reminder cannot be asked, as it is only a reminder", async () => {
    const { dir, write, git } = appFolder(project);
    write("src/app/page.tsx", ["// changed"]);
    git("commit", "-q", "-am", "Tidy");
    const away = async () => {
      throw new TypeError("fetch failed");
    };
    const out: string[] = [];
    expect(await run(["hook", "run"], { cwd: dir, print: (s) => void out.push(s), fetch: away, env: {} })).toBe(0);
    expect(out).toEqual([]);
  });

  it("never stops a commit: with the server away, the commit is made and one line says so", { timeout: 60_000 }, async () => {
    const c = await comment(project);
    const { dir, write, git } = appFolder(project);
    const before = git("rev-parse", "HEAD");
    // The hook as installed, run by git itself, sending to a port nothing listens on.
    await run(["hook", "install", "--server", "http://127.0.0.1:9"], { cwd: dir, print: () => {}, env: {} });
    expect(fs.readFileSync(hookOf(dir), "utf8")).toContain(BIN.replace(/\\/g, "/"));
    write("src/app/page.tsx", ["// changed"]);
    // Git shows what a hook prints on its error stream.
    const made = spawnSync("git", ["-c", "user.name=Test", "-c", "user.email=test@localhost", "-c", "commit.gpgsign=false", "commit", "-am", `Fixes ${c.number}`], { cwd: dir, encoding: "utf8" });
    expect(made.status).toBe(0);
    const said = made.stdout + made.stderr;
    expect(said, said).toMatch(/Pinpoint at http:\/\/127\.0\.0\.1:9 could not link this commit: Cannot reach the Pinpoint server at http:\/\/127\.0\.0\.1:9 .* The commit stands\./);
    expect(git("rev-parse", "HEAD")).not.toBe(before);
    expect(git("log", "-1", "--format=%s")).toBe(`Fixes ${c.number}`);
  });

  it("asks which of install, remove or run", async () => {
    await expect(run(["hook"], { cwd: os.tmpdir(), print: () => {}, env: {} })).rejects.toThrow('"pinpoint hook" needs install, remove or run.');
    await expect(run(["hook", "install", "--project", "x"], { cwd: os.tmpdir(), print: () => {}, env: {} })).rejects.toThrow(/is not inside a git repository/);
  });
});

describe("reporting a deploy (M3 step 8, 12.3, D-118)", () => {
  let project: string;
  beforeEach(async () => {
    project = `ship${crypto.randomBytes(3).toString("hex")}`;
    await db.store.saveProject({ key: project, name: "Deploy test", allowedOrigins: [], sharedFolders: [] });
  });
  const deployIn = async (dir: string, ...args: string[]) => {
    const out: string[] = [];
    expect(await run(["deploy", ...args], { cwd: dir, print: (s) => void out.push(s.trimEnd()), fetch: fetcher, env: {} })).toBe(0);
    return out;
  };
  const AT = "Pinpoint at http://127.0.0.1:3475:";
  const statusOf = async (number: string) => commentSchema.parse(await (await app.request(`/api/comments/${number}`)).json()).status;

  it("reads what went out with git, links Fixes from the messages, and says what is live now", async () => {
    const byHand = await comment(project, { environment: "demo" });
    const byMessage = await comment(project, { environment: "demo" });
    const { dir, write, git } = appFolder(project);
    write("src/app/page.tsx", ["// refunds"]);
    git("commit", "-q", "-am", "Count refunds");
    await changeStatus({ codeDir: dir, project, client: client() }, byHand.number, { action: "claim" });
    await fixed({ codeDir: dir, project, client: client() }, byHand.number, "Counted refunds.");
    write("src/app/page.tsx", ["// chart"]);
    git("commit", "-q", "-am", `Line chart\n\nFixes ${byMessage.number}, moved to UTF-8`);
    const head = git("rev-parse", "HEAD");
    expect(await deployIn(dir, "--env", "demo")).toEqual([
      `${AT} recorded the deploy of ${head.slice(0, 7)} to demo (the first deploy there; read the 3 newest commits).`,
      `${AT} ${byMessage.number} is fixed in ${head.slice(0, 7)}, and already live where it was made.`,
      `${AT} live on demo now: ${byHand.number}, ${byMessage.number}.`,
    ]);
    expect([await statusOf(byHand.number), await statusOf(byMessage.number)]).toEqual(["live", "live"]);

    write("src/app/page.tsx", ["// tidy"]);
    git("commit", "-q", "-am", "Tidy");
    expect(await deployIn(dir, "--env", "demo")).toEqual([`${AT} recorded the deploy of ${git("rev-parse", "HEAD").slice(0, 7)} to demo (1 commit went out since ${head.slice(0, 7)}).`, `${AT} no comments went live.`]);
    expect((await deployIn(dir, "--env", "demo"))[0]).toMatch(/\(it was already the live commit\)\.$/);
  });

  it("finds a fix made before the last deploy, linked only after it", async () => {
    const late = await comment(project, { environment: "production" });
    const { dir, write, git } = appFolder(project);
    write("src/app/page.tsx", ["// fix"]);
    git("commit", "-q", "-am", "The fix, linked later");
    const fix = git("rev-parse", "HEAD");
    write("src/app/page.tsx", ["// more"]);
    git("commit", "-q", "-am", "More");
    await deployIn(dir, "--env", "production");
    // Linked by hand after that deploy: its commit is already out, so it is live at once.
    await changeStatus({ codeDir: dir, project, client: client() }, late.number, { action: "claim" });
    expect((await fixed({ codeDir: dir, project, client: client() }, late.number, "Done.", fix)).comment.status).toBe("live");
  });

  it("warns when the copy holds only its newest commits, as CI's quick download does (D-120)", async () => {
    const { dir, write, git } = appFolder(project);
    write("src/app/page.tsx", ["// second"]);
    git("commit", "-q", "-am", "Second");
    const copy = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-cli-shallow-"));
    made.push(copy);
    execFileSync("git", ["clone", "-q", "--depth", "1", `file://${dir.replace(/\\/g, "/")}`, copy]);
    const said = await deployIn(copy, "--env", "demo");
    expect(said).toContain(`${AT} this copy of the repository has only its newest commits, so fixes in older ones may be missed. Give the deploy the whole history (in GitHub Actions: fetch-depth: 0).`);
    // The whole history gives no warning.
    expect((await deployIn(dir, "--env", "demo")).join("\n")).not.toContain("only its newest commits");
  });

  it("asks for an environment that has deploys", async () => {
    const { dir } = appFolder(project);
    await expect(run(["deploy"], { cwd: dir, print: () => {}, fetch: fetcher, env: {} })).rejects.toThrow('"pinpoint deploy" needs the environment the app was put on: --env demo or --env production.');
    await expect(run(["deploy", "--env", "local"], { cwd: dir, print: () => {}, fetch: fetcher, env: {} })).rejects.toThrow("local is your own computer, so it has no deploys. Use --env demo or --env production.");
  });
});
