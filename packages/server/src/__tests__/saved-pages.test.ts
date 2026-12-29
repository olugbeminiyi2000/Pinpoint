// The saved-comments pages (D-057): what each comment saved, drawn by the server as plain HTML.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { commentSchema, uploadTicketSchema, type Comment } from "@pinpointjs/shared";
import { exampleAnchor, exampleNewComment } from "@pinpointjs/shared/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ACTING_AS_HEADER, makeApp, type PinpointApp } from "../api/app";
import { freshPictures, type PicturesUnderTest } from "./pictures-under-test";
import { seedProjects } from "../seed/seed-projects";
import { freshStore, type StoreUnderTest } from "./store-under-test";

const ORIGIN = "http://localhost:3461";
let db: StoreUnderTest;
let app: PinpointApp;
let pictureDir: string;
let pics: PicturesUnderTest;

beforeAll(async () => {
  db = await freshStore();
  await seedProjects(db.store);
  const author = await db.store.savePerson("reviewer@localhost", "Local reviewer");
  pictureDir = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-saved-"));
  pics = await freshPictures();
  app = makeApp({
    store: db.store,
    pictures: pics.storage,
    secret: crypto.randomBytes(32),
    publicUrl: "http://localhost:3475",
    widgetDir: path.join(pictureDir, "no-widget"),
    author,
    agent: await db.store.savePerson("agent@localhost", "Agent"),
  });
});

afterAll(async () => {
  await pics?.drop();
  await db?.drop();
  if (pictureDir) fs.rmSync(pictureDir, { recursive: true, force: true });
});

const send = (pathname: string, body: unknown, method = "POST") =>
  app.request(pathname, { method, headers: { "Content-Type": "application/json", Origin: ORIGIN }, body: JSON.stringify(body) });
const make = async (overrides = {}) =>
  commentSchema.parse(await (await send("/api/projects/sample/comments", exampleNewComment({ client_id: crypto.randomUUID(), ...overrides }))).json());
const webp = (size: number) => {
  const bytes = new Uint8Array(size);
  bytes.set(new TextEncoder().encode("RIFF"), 0);
  bytes.set(new TextEncoder().encode("WEBP"), 8);
  return bytes;
};
async function addPicture(comment: Comment, kind: "close_up" | "screen", mixed = false) {
  const ticket = uploadTicketSchema.parse(
    await (await send("/api/uploads", { comment: comment.number, kind, width: 1280, height: 800, bytes: 64, mixed, content_type: "image/webp" })).json(),
  );
  await app.request(new URL(ticket.upload_url).pathname, { method: "PUT", headers: { "Content-Type": "image/webp" }, body: webp(64) });
}
const open = async (pathname: string) => {
  const response = await app.request(pathname);
  return { response, body: await response.text() };
};

describe("the list", () => {
  it("lists the project's comments, newest first, each linking to the whole comment", async () => {
    const first = await make({ text: "The first one." });
    const second = await make({ text: "The second one.\nWith a second line." });
    const { response, body } = await open("/saved/sample");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(body.indexOf(second.number)).toBeLessThan(body.indexOf(first.number));
    expect(body).toContain(`href="/saved/sample/${second.number}"`);
    expect(body).toContain("The second one.");
    expect(body).not.toContain("With a second line."); // the first line only
    expect(body).toContain("src/dashboard/components/sales-figures.tsx:22:8"); // where to start in the code
  });

  it("shows a comment's title when it has one, and its first line under it (D-061)", async () => {
    const titled = await make({ title: "Refund button is hidden", text: "It sits under the table.\nOn small screens." });
    expect(titled.title).toBe("Refund button is hidden");
    const { body } = await open("/saved/sample");
    expect(body).toContain("<strong>Refund button is hidden</strong>");
    expect(body).toContain("It sits under the table.");
    const whole = await open(`/saved/sample/${titled.number}`);
    expect(whole.body).toContain('<h2 class="comment-title">Refund button is hidden</h2>');
    expect(whole.body).toContain(`<title>${titled.number}: Refund button is hidden`);
    expect(whole.body).toContain('<link rel="icon" href="/inbox/icon.svg" type="image/svg+xml">');
    const untitled = await make({ title: null });
    expect(untitled.title).toBeNull();
    expect((await open(`/saved/sample/${untitled.number}`)).body).not.toContain('class="comment-title"');
  });

  it("answers the browser's request for a tab icon with nothing, not with an error", async () => {
    expect((await app.request("/favicon.ico")).status).toBe(204);
  });

  it("says so plainly for a project or page that does not exist", async () => {
    const unknown = await open("/saved/nothing-here");
    expect(unknown.response.status).toBe(404);
    expect(unknown.body).toContain("There is no project with that key.");
    const badPage = await open("/saved/sample?next=not-a-marker");
    expect(badPage.response.status).toBe(404);
    expect(badPage.body).toContain("That page of the list does not exist.");
  });
});

describe("one comment", () => {
  it("shows what was picked, where it is in the code, the page and what was recorded", async () => {
    const words = { exact: "revenue after refunds", prefix: "Show this as ", suffix: " for the month" };
    const c = await make({ anchor: exampleAnchor({ words }) });
    const { response, body } = await open(`/saved/sample/${c.number}`);
    expect(response.status).toBe(200);
    expect(body).toContain("Show this as revenue after refunds.");
    expect(body).toContain("Text: $12,480");
    expect(body).toContain("<mark>revenue after refunds</mark>");
    expect(body).toContain("<code>src/components/figure-card.tsx</code>, line 14, column 6"); // drawn at
    expect(body).toContain("<code>src/app/page.tsx</code>, line 9, column 4"); // used at
    expect(body).toContain("1280 by 800");
    expect(body).toContain("http://localhost:3461/api/orders?page=1");
    expect(body).toContain("Everything as stored");
  });

  it("draws the picked box over the whole-screen picture where it was on the screen", async () => {
    // Measured from the page's top: 280 down, with the page scrolled 100, so 180 down the screen.
    const c = await make({ anchor: exampleAnchor({ rect: { x: 320, y: 280, w: 96, h: 28 }, scroll: { x: 0, y: 100 }, area: { x: 8, y: 4, w: 40, h: 12 } }) });
    await addPicture(c, "screen");
    await addPicture(c, "close_up");
    const { body } = await open(`/saved/sample/${c.number}`);
    expect(body).toContain('class="box element" style="left:25.000%;top:22.500%;width:7.500%;height:3.500%"');
    expect(body).toContain('class="box area" style="left:25.625%;top:23.000%;width:3.125%;height:1.500%"');
    const addresses = [...body.matchAll(/<img src="(\/files\/[^"]+)"/g)].map((m) => m[1]!);
    expect(addresses).toHaveLength(2);
    const image = await app.request(addresses[0]!);
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/webp");
  });

  it("says a picture is possibly mixed, beside that picture only (D-063)", async () => {
    const c = await make();
    await addPicture(c, "screen", true);
    await addPicture(c, "close_up", false);
    const { body } = await open(`/saved/sample/${c.number}`);
    expect(body.match(/<p class="mixed">Possibly mixed/g)).toHaveLength(1);
    expect(body.indexOf('class="mixed"')).toBeLessThan(body.indexOf("Close-up"));
    const plain = await make();
    await addPicture(plain, "screen");
    expect((await open(`/saved/sample/${plain.number}`)).body).not.toContain('class="mixed"');
  });

  it("says a picture was not included, rather than showing nothing", async () => {
    const c = await make();
    const { body } = await open(`/saved/sample/${c.number}`);
    expect(body.match(/Not included\./g)).toHaveLength(2);
  });

  it("shows stored text as text: nothing a reviewer typed can run on the page", async () => {
    const c = await make({ text: "<script>alert(1)</script> & more", plain_name: '<img src=x onerror="alert(2)">' });
    const { response, body } = await open(`/saved/sample/${c.number}`);
    expect(body).not.toContain("<script>alert(1)</script>");
    expect(body).not.toContain("<img src=x");
    expect(body).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &amp; more");
    expect(response.headers.get("content-security-policy")).toContain("default-src 'none'");
    const list = await open("/saved/sample");
    expect(list.body).not.toContain("<script>alert(1)</script>");
  });

  it("does not show a comment under another project's address", async () => {
    const c = await make();
    const { response, body } = await open(`/saved/other/${c.number}`);
    expect(response.status).toBe(404);
    expect(body).toContain("There is no comment with that number in this project.");
  });
});

describe("local mode (design.md 15)", () => {
  it("lists local comments apart from the demo's, local first, with a count for each", async () => {
    await make({ text: "Made while developing." });
    await make({ environment: "demo", text: "Made on the demo." });
    const local = await open("/saved/sample");
    expect(local.body).toMatch(/<a class="env-tab" href="\/saved\/sample\?environment=local" aria-current="page">Local <span class="count">\d+<\/span><\/a>/);
    expect(local.body).toContain('<a class="env-tab" href="/saved/sample?environment=demo">Demo <span class="count">1</span></a>');
    expect(local.body).not.toContain("Production");
    expect(local.body).toContain("Made while developing.");
    expect(local.body).not.toContain("Made on the demo.");
    const demo = await open("/saved/sample?environment=demo");
    expect(demo.body).toContain("Made on the demo.");
    expect(demo.body).not.toContain("Made while developing.");
    expect(demo.body).toMatch(/environment=demo" aria-current="page">Demo/);
    expect((await open("/saved/sample?environment=nowhere")).response.status).toBe(404);
  });
  it("lets the API ask for one environment's comments", async () => {
    const listed = await app.request("/api/projects/sample/comments?environment=demo");
    const items = ((await listed.json()) as { items: { environment: string; text: string }[] }).items;
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((item) => item.environment === "demo")).toBe(true);
    expect((await app.request("/api/projects/sample/comments?environment=nowhere")).status).toBe(400);
  });
  it("says a local comment's lines are from the working copy, and that the commit is where the dev server started", async () => {
    const local = await make({ changed: false, anchor: exampleAnchor({ owners: ["FigureCard", "SalesFigures", "Page"] }) });
    const { body } = await open(`/saved/sample/${local.number}`);
    expect(body).toContain("Lines from the working copy when it was made");
    expect(body).toContain("Dev server started from <span class=\"mono\">");
    expect(body).not.toContain("With unsaved changes");
    expect(body).toContain("<dt>Made by</dt><dd class=\"mono\">Page › SalesFigures › FigureCard</dd>");
  });
  it("keeps a stamped build's commit and its unsaved changes flag, and leaves out an owner chain it does not have", async () => {
    const built = await make({ changed: true, anchor: exampleAnchor({ pp_id: "k3x9m2pq7", usage_chain: [] }) });
    const { body } = await open(`/saved/sample/${built.number}`);
    expect(body).toContain("With unsaved changes");
    expect(body).not.toContain("Lines from the working copy");
    expect(body).not.toContain("<dt>Made by</dt>");
  });
});

describe("where a comment stands, and its thread (M2 step 6)", () => {
  const COMMIT = "0123456789abcdef0123456789abcdef01234567";
  const act = (number: string, what: string, body: unknown, asAgent = true) =>
    app.request(`/api/comments/${number}/${what}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(asAgent ? { [ACTING_AS_HEADER]: "agent" } : {}) },
      body: JSON.stringify(body),
    });
  const between = (body: string, from: string, to: string) => body.slice(body.indexOf(from), body.indexOf(to, body.indexOf(from)));

  it("a new comment: open, and a thread that only says who made it", async () => {
    const c = await make();
    const { body } = await open(`/saved/sample/${c.number}`);
    expect(body).toContain('<span class="tag status open">Open</span>');
    expect(body).toContain("<h2>Thread (1)</h2>");
    expect(body).toContain("<strong>Local reviewer</strong> made it.");
    expect(body).toContain("No replies or changes yet.");
    expect(body).not.toContain('class="standing');
  });

  it("claimed and replied to by the agent: who is on it since when, and each event in order with what was written", async () => {
    const c = await make();
    expect((await act(c.number, "status", { action: "claim" })).status).toBe(200);
    expect((await act(c.number, "replies", { text: "Which month?\n<b>Last</b> & this one" })).status).toBe(201);
    const { body } = await open(`/saved/sample/${c.number}`);
    expect(body).toContain('<span class="tag status working">In progress</span>');
    expect(body).toMatch(/<p class="standing working">Being worked on by <strong>Agent<\/strong>, since [^<]+\.<\/p>/);
    const thread = between(body, "<h2>Thread (3)</h2>", "</ol>");
    expect(thread.indexOf("made it.")).toBeLessThan(thread.indexOf("<strong>Agent</strong> claimed it."));
    expect(thread.indexOf("claimed it.")).toBeLessThan(thread.indexOf("<strong>Agent</strong> replied:"));
    // What the agent wrote is kept as text, line breaks and all (text-block keeps them).
    expect(thread).toContain('<p class="text-block said">Which month?\n&lt;b&gt;Last&lt;/b&gt; &amp; this one</p>');
    expect(body).not.toContain("No replies or changes yet.");
  });

  it("fixed: the commit, by whom, and the note", async () => {
    const c = await make();
    await act(c.number, "status", { action: "claim" });
    expect((await act(c.number, "fix", { commit: COMMIT, note: "Refunds shown under the total." })).status).toBe(200);
    const { body } = await open(`/saved/sample/${c.number}`);
    expect(body).toContain('<span class="tag status done">Fixed</span>');
    expect(body).toMatch(/<p class="standing done">Fixed in <span class="mono">0123456<\/span> by <strong>Agent<\/strong>, [^<]+\.<\/p>/);
    expect(body).toContain('<strong>Agent</strong> marked it fixed in <span class="mono">0123456</span>:');
    expect(body).toContain("Refunds shown under the total.");
  });

  it("fixed with no commit: says so, by whom, and the note (D-164)", async () => {
    const c = await make();
    await act(c.number, "status", { action: "claim" });
    expect((await act(c.number, "fix", { note: "Changed in the settings." })).status).toBe(200);
    const { body } = await open(`/saved/sample/${c.number}`);
    expect(body).toMatch(/<p class="standing done">Fixed by <strong>Agent<\/strong>, [^<]+, with no commit linked\.<\/p>/);
    expect(body).toContain("<strong>Agent</strong> marked it fixed, with no commit linked:");
    expect(body).toContain("Changed in the settings.");
  });

  it("reopened: says who it is for, whoever worked on it last (D-166)", async () => {
    const c = await make();
    await act(c.number, "status", { action: "claim" });
    await act(c.number, "fix", { note: "Changed in the settings." });
    expect((await act(c.number, "status", { action: "reopen", text: "Still wrong." }, false)).status).toBe(200);
    const { body } = await open(`/saved/sample/${c.number}`);
    expect(body).toContain('<p class="standing working">Reopened for <strong>Agent</strong>, who worked on it last.</p>');
  });

  it("let go, then closed by a person with a reason: each said in plain words", async () => {
    const c = await make();
    await act(c.number, "status", { action: "claim" });
    await act(c.number, "status", { action: "unclaim" });
    expect((await act(c.number, "status", { action: "wont_do", text: "The bank sends it like this." }, false)).status).toBe(200);
    const { body } = await open(`/saved/sample/${c.number}`);
    expect(body).toContain('<span class="tag status closed">Won&#39;t do</span>');
    expect(body).toContain("<strong>Agent</strong> let it go; it is open again.");
    expect(body).toContain("<strong>Local reviewer</strong> marked it won&#39;t do:");
    expect(body).toContain("The bank sends it like this.");
    expect(body).not.toContain('class="standing');
  });

  it("the list shows each comment's status", async () => {
    const c = await make({ text: "Listed with its status." });
    await act(c.number, "status", { action: "claim" });
    const { body } = await open("/saved/sample");
    expect(body).toContain("<th>Status</th>");
    expect(between(body, `href="/saved/sample/${c.number}"`, "</tr>")).toContain('<span class="tag status working">In progress</span>');
  });
});
