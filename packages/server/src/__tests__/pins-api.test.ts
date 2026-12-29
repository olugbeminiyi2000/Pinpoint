// The pins of one page (design.md 6.6, D-112, D-157): the widget asks for the comments made on the
// page it is on, in the place it runs in, to draw a pin at each one's part of the page. Every status
// comes, newest first, with what finds the part again, the close-up for one that cannot be placed,
// and the asker's own part in each for the "mine" filter. Against a real database, in team mode.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { apiErrorSchema, commentSchema, pinsSchema, uploadTicketSchema, widgetTokenSchema, type Comment, type Pins } from "@pinpointjs/shared";
import { exampleNewComment } from "@pinpointjs/shared/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeApp, type PinpointApp } from "../api/app";
import { SESSION_COOKIE } from "../auth/auth-routes";
import { SetupCode } from "../auth/setup-code";
import { newToken, tokenHash } from "../auth/tokens";
import { DiskStorage } from "../pictures/disk-storage";
import { seedProjects } from "../seed/seed-projects";
import type { PersonRecord } from "../store/store";
import { freshStore, type StoreUnderTest } from "./store-under-test";

const SERVER = "http://localhost:3475";
const APP = "http://localhost:3461";
let db: StoreUnderTest;
let app: PinpointApp;
let owner: Someone;
let dev: Someone;
let rita: Someone;
let pictureDir: string;

type Someone = { person: PersonRecord; cookie: string };

async function someone(name: string): Promise<Someone> {
  const email = `${name.toLowerCase().replace(/\s+/g, ".")}.${crypto.randomBytes(3).toString("hex")}@example.com`;
  const person = await db.store.savePerson(email, name);
  const cookie = newToken();
  await db.store.createSession(person.id, tokenHash(cookie), new Date(Date.now() + 86_400_000));
  return { person, cookie };
}

async function withRole(name: string, roleName: string, project = "sample"): Promise<Someone> {
  const made = await someone(name);
  expect(await db.store.giveRole({ projectKey: project, personId: made.person.id, roleName, by: owner.person.id })).toBe("given");
  return made;
}

function send(who: Someone, method: string, pathname: string, body?: unknown) {
  const headers: Record<string, string> = { Cookie: `${SESSION_COOKIE}=${who.cookie}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return app.request(pathname, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}

async function refusal(response: Response, status: number): Promise<string> {
  const text = await response.text();
  expect(response.status, text).toBe(status);
  return apiErrorSchema.parse(JSON.parse(text)).error.message;
}

// A comment made on `url` in `environment`.
async function madeOn(who: Someone, url: string, environment: "demo" | "production" = "demo", title: string | null = null): Promise<Comment> {
  const base = exampleNewComment();
  const made = await send(who, "POST", "/api/projects/sample/comments", exampleNewComment({ client_id: crypto.randomUUID(), environment, title, page: { ...base.page, url } }));
  expect(made.status, await made.clone().text()).toBe(201);
  return commentSchema.parse(await made.json());
}

const pinsAs = (who: Someone, query: string) => send(who, "GET", `/api/projects/sample/pins?${query}`);
async function pins(who: Someone, page: string, env = "demo"): Promise<Pins> {
  const r = await pinsAs(who, new URLSearchParams({ env, page }).toString());
  expect(r.status, await r.clone().text()).toBe(200);
  return pinsSchema.parse(await r.json());
}

const webp = (size: number) => {
  const bytes = new Uint8Array(size);
  bytes.set(new TextEncoder().encode("RIFF"), 0);
  bytes.set(new TextEncoder().encode("WEBP"), 8);
  return bytes;
};

async function closeUpFor(who: Someone, number: string) {
  const asked = await send(who, "POST", "/api/uploads", { comment: number, kind: "close_up", width: 200, height: 100, bytes: 64, mixed: false, content_type: "image/webp" });
  expect(asked.status, await asked.clone().text()).toBe(201);
  const ticket = uploadTicketSchema.parse(await asked.json());
  const stored = await app.request(new URL(ticket.upload_url).pathname, { method: "PUT", headers: { "Content-Type": "image/webp" }, body: webp(64) });
  expect(stored.status, await stored.clone().text()).toBeLessThan(300);
}

beforeAll(async () => {
  db = await freshStore();
  await seedProjects(db.store);
  await db.store.saveProject({ key: "other", name: "Other app", allowedOrigins: [], sharedFolders: [] });
  const local = await db.store.savePerson("reviewer@localhost", "Local reviewer");
  const agent = await db.store.savePerson("agent@localhost", "Agent");
  pictureDir = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-pins-"));
  app = makeApp({
    mode: "team",
    setupCode: new SetupCode(null),
    store: db.store,
    pictures: new DiskStorage(pictureDir),
    secret: crypto.randomBytes(32),
    publicUrl: SERVER,
    widgetDir: pictureDir,
    author: local,
    agent,
  });
  const made = await db.store.createFirstOwner({ email: "owner@example.com", name: "Olu Owner", passwordHash: "hash" });
  if (!("person" in made)) throw new Error("no owner");
  const cookie = newToken();
  await db.store.createSession(made.person.id, tokenHash(cookie), new Date(Date.now() + 86_400_000));
  owner = { person: made.person, cookie };
  dev = await withRole("Dele Developer", "Developer");
  rita = await withRole("Rita Reviewer", "Reviewer");
});

afterAll(async () => {
  await db?.drop();
  if (pictureDir) fs.rmSync(pictureDir, { recursive: true, force: true });
});

describe("the pins of one page", () => {
  it("are the comments made on that page, with any query, in that place, of every status, newest first", async () => {
    const first = await madeOn(rita, `${APP}/orders/7`, "demo", "First");
    const queried = await madeOn(rita, `${APP}/orders/7?tab=refunds#top`, "demo", "With a query");
    await madeOn(rita, `${APP}/orders/70`, "demo", "Another page");
    await madeOn(rita, `${APP}/orders/7/edit`, "demo", "A page under it");
    await madeOn(rita, `${APP}/orders/7`, "production", "Another place");
    expect((await send(dev, "POST", `/api/comments/${first.number}/status`, { action: "claim" })).status).toBe(200);
    expect((await send(dev, "POST", `/api/comments/${first.number}/status`, { action: "wont_do", text: "Not now." })).status).toBe(200);
    const got = await pins(dev, "/orders/7");
    expect(got.items.map((p) => p.title)).toEqual(["With a query", "First"]);
    expect(got.more).toBe(false);
    expect(got.items[1]).toMatchObject({ number: first.number, status: "wont_do", author: { name: "Rita Reviewer" }, claimed_by: { name: "Dele Developer" }, commit: first.commit, plain_name: first.plain_name });
    // What finds the part again comes as it was saved.
    expect(got.items[0]!.anchor).toEqual(queried.anchor);
    expect((await pins(dev, "/orders/7", "production")).items.map((p) => p.title)).toEqual(["Another place"]);
    expect((await pins(dev, "/nothing-here")).items).toEqual([]);
  });

  it("carries each one's close-up, for a pin that cannot be placed", async () => {
    const pictured = await madeOn(rita, `${APP}/pictured`);
    await madeOn(rita, `${APP}/pictured`);
    await closeUpFor(rita, pictured.number);
    const got = await pins(dev, "/pictured");
    const withPicture = got.items.find((p) => p.number === pictured.number)!;
    const kept = commentSchema.parse(await (await send(owner, "GET", `/api/comments/${pictured.number}`)).json());
    expect(withPicture.close_up).toBe(kept.pictures.find((p) => p.kind === "close_up")!.id);
    expect(got.items.find((p) => p.number !== pictured.number)!.close_up).toBeNull();
  });

  it("says the asker's part in each: made it, holds it, or it was passed on to them", async () => {
    const made = await madeOn(dev, `${APP}/mine`, "demo", "Made by Dele");
    const held = await madeOn(rita, `${APP}/mine`, "demo", "Held by Dele");
    const passed = await madeOn(rita, `${APP}/mine`, "demo", "Passed to Dele");
    await madeOn(rita, `${APP}/mine`, "demo", "Nothing to Dele");
    expect((await send(dev, "POST", `/api/comments/${held.number}/status`, { action: "claim" })).status).toBe(200);
    expect((await send(owner, "POST", `/api/comments/${passed.number}/pass`, { to: dev.person.id, note: "Yours, Dele." })).status).toBe(200);
    const seen = (await pins(dev, "/mine")).items;
    const mine = Object.fromEntries(seen.map((p) => [p.title, p.mine]));
    // Who holds it and who it was passed to are said by name, as the panel shows them.
    expect(Object.fromEntries(seen.map((p) => [p.title, [p.claimed_by?.name ?? null, p.passed_to?.name ?? null]]))).toEqual({
      "Made by Dele": [null, null],
      "Held by Dele": ["Dele Developer", null],
      "Passed to Dele": [null, "Dele Developer"],
      "Nothing to Dele": [null, null],
    });
    expect(mine).toEqual({
      "Made by Dele": { made: true, claimed: false, passed: false, tagged: false },
      "Held by Dele": { made: false, claimed: true, passed: false, tagged: false },
      "Passed to Dele": { made: false, claimed: false, passed: true, tagged: false },
      "Nothing to Dele": { made: false, claimed: false, passed: false, tagged: false },
    });
    // The same pins, asked by someone else, are theirs or not by the same rule.
    const ritas = Object.fromEntries((await pins(rita, "/mine")).items.map((p) => [p.title, p.mine.made]));
    expect(ritas).toEqual({ "Made by Dele": false, "Held by Dele": true, "Passed to Dele": true, "Nothing to Dele": true });
    expect(made.number).toBeTruthy();
  });

  it("stops at the most asked for and says there were more", async () => {
    for (const n of [1, 2, 3]) await madeOn(rita, `${APP}/many`, "demo", `Many ${n}`);
    const two = await db.store.pinsOn("sample", "demo", "/many", dev.person.id, 2);
    expect(two.items.map((p) => p.title)).toEqual(["Many 3", "Many 2"]);
    expect(two.more).toBe(true);
    expect((await db.store.pinsOn("sample", "demo", "/many", dev.person.id, 3)).more).toBe(false);
  });

  it("says what is wrong with the question", async () => {
    expect(await refusal(await pinsAs(dev, "env=demo&page=orders"), 400)).toMatch(/^The pins cannot be read\./);
    expect(await refusal(await pinsAs(dev, "env=staging&page=%2F"), 400)).toMatch(/^The pins cannot be read\./);
    expect(await refusal(await pinsAs(dev, "env=demo"), 400)).toMatch(/^The pins cannot be read\./);
  });

  it("needs `view` on the project: a role without it, and someone off the project, are told there is no such project", async () => {
    await madeOn(rita, `${APP}/private`);
    const ci = await withRole("Cee Eye", "CI");
    const stranger = await someone("Sam Stranger");
    for (const who of [ci, stranger]) expect(await refusal(await pinsAs(who, "env=demo&page=%2Fprivate"), 404)).toMatch(/project/i);
  });

  it("are given to the widget, signed in as its person, from one of the project's addresses", async () => {
    await madeOn(rita, `${APP}/widget-page`, "demo", "Seen from the widget");
    const made = await send(dev, "POST", "/api/widget-token", { project: "sample", origin: APP });
    expect(made.status, await made.clone().text()).toBe(201);
    const { token } = widgetTokenSchema.parse(await made.json());
    const asked = (origin: string) => app.request("/api/projects/sample/pins?env=demo&page=%2Fwidget-page", { headers: { Authorization: `Bearer ${token}`, Origin: origin } });
    const r = await asked(APP);
    expect(r.status, await r.clone().text()).toBe(200);
    expect(pinsSchema.parse(await r.json()).items.map((p) => p.title)).toEqual(["Seen from the widget"]);
    expect((await asked("http://evil.example")).status).toBe(401);
  });

  it("can be worked on from the widget's panel with its sign-in: read in full, replied to, claimed, passed on, the close-up shown", async () => {
    const pin = await madeOn(rita, `${APP}/work-here`, "demo", "Worked from the widget");
    await closeUpFor(rita, pin.number);
    const made = await send(dev, "POST", "/api/widget-token", { project: "sample", origin: APP });
    const { token } = widgetTokenSchema.parse(await made.json());
    const asWidget = (method: string, pathname: string, body?: unknown) =>
      app.request(pathname, {
        method,
        headers: { Authorization: `Bearer ${token}`, Origin: APP, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    const ok = async (r: Response, status = 200) => {
      expect(r.status, await r.clone().text()).toBe(status);
      return r.json() as Promise<Record<string, unknown>>;
    };
    expect((await ok(await asWidget("GET", "/api/projects/sample/access"))).permissions).toEqual(expect.arrayContaining(["view", "reply", "pass_on"]));
    const [seen] = pinsSchema.parse(await ok(await asWidget("GET", "/api/projects/sample/pins?env=demo&page=%2Fwork-here"))).items;
    expect(commentSchema.parse(await ok(await asWidget("GET", `/api/comments/${pin.number}`))).number).toBe(pin.number);
    expect(commentSchema.parse(await ok(await asWidget("POST", `/api/comments/${pin.number}/replies`, { text: "On it" }), 201)).thread.some((e) => e.type === "reply")).toBe(true);
    expect(commentSchema.parse(await ok(await asWidget("POST", `/api/comments/${pin.number}/status`, { action: "claim" }))).claimed_by?.name).toBe("Dele Developer");
    const targets = (await ok(await asWidget("GET", "/api/projects/sample/pass-to"))).items as { id: string }[];
    expect(targets.map((t) => t.id)).toContain(rita.person.id);
    expect(commentSchema.parse(await ok(await asWidget("POST", `/api/comments/${pin.number}/pass`, { to: rita.person.id, note: "Yours to check" }))).passed_to?.name).toBe("Rita Reviewer");
    expect(String((await ok(await asWidget("GET", `/api/files/${seen!.close_up}`))).url)).toMatch(/^http:\/\/localhost:3475\/files\//);
  });
});
