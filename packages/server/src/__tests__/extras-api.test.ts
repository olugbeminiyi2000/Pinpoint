// Extras on a comment (design.md 13.1, D-108, D-156): links and small images anyone who may reply
// adds after the comment was made, up to the project's most (5 to start, 0 to 20). A link is kept as
// written, only http or https; an image comes through a short-lived upload address, is seen through
// another, and counts toward the project's space. Against a real database, in team mode.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { apiErrorSchema, changesSchema, commentSchema, fileTicketSchema, keyMadeSchema, uploadTicketSchema, type Comment } from "@pinpointjs/shared";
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
let db: StoreUnderTest;
let app: PinpointApp;
let owner: Someone;
let dev: Someone;
let pictureDir: string;

type Someone = { person: PersonRecord; cookie: string };
type Caller = Someone | { token: string };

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

function send(who: Caller, method: string, pathname: string, body?: unknown) {
  const headers: Record<string, string> = "token" in who ? { Authorization: `Bearer ${who.token}` } : { Cookie: `${SESSION_COOKIE}=${who.cookie}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return app.request(pathname, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}

async function refusal(response: Response, status: number): Promise<string> {
  const text = await response.text();
  expect(response.status, text).toBe(status);
  return apiErrorSchema.parse(JSON.parse(text)).error.message;
}

async function newComment(who: Someone, project = "sample"): Promise<Comment> {
  const made = await send(who, "POST", `/api/projects/${project}/comments`, exampleNewComment({ client_id: crypto.randomUUID(), kind: "change" }));
  expect(made.status, await made.clone().text()).toBe(201);
  return commentSchema.parse(await made.json());
}

const link = (who: Caller, number: string, url: string, label: string | null = null) => send(who, "POST", `/api/comments/${number}/links`, { url, label });

async function linked(who: Caller, number: string, url: string, label: string | null = null): Promise<Comment> {
  const r = await link(who, number, url, label);
  expect(r.status, await r.clone().text()).toBe(201);
  return commentSchema.parse(await r.json());
}

// The smallest valid-looking WebP: the 12-byte header, then filler.
const webp = (size: number) => {
  const bytes = new Uint8Array(size);
  bytes.set(new TextEncoder().encode("RIFF"), 0);
  bytes.set(new TextEncoder().encode("WEBP"), 8);
  return bytes;
};
const askImage = (who: Caller, number: string, more: Record<string, unknown> = {}) => send(who, "POST", `/api/comments/${number}/images`, { width: 640, height: 400, bytes: 64, content_type: "image/webp", ...more });
const put = (url: string, bytes: Uint8Array) => app.request(new URL(url).pathname, { method: "PUT", headers: { "Content-Type": "image/webp" }, body: bytes });

async function imaged(who: Caller, number: string, size = 64): Promise<Comment> {
  const asked = await askImage(who, number, { bytes: size });
  expect(asked.status, await asked.clone().text()).toBe(201);
  const ticket = uploadTicketSchema.parse(await asked.json());
  const stored = await put(ticket.upload_url, webp(size));
  expect(stored.status, await stored.clone().text()).toBe(201);
  return commentSchema.parse(await stored.json());
}

async function setLimits(key: string, more: Record<string, number | null>) {
  const project = (await db.store.findProject(key))!;
  await db.store.updateSettings(key, { name: project.name, allowedOrigins: project.allowedOrigins, sharedFolders: [], limits: { ...project.limits, ...more } }, owner.person.id);
}

beforeAll(async () => {
  db = await freshStore();
  await seedProjects(db.store);
  await db.store.saveProject({ key: "other", name: "Other app", allowedOrigins: [], sharedFolders: [] });
  const local = await db.store.savePerson("reviewer@localhost", "Local reviewer");
  const agent = await db.store.savePerson("agent@localhost", "Agent");
  pictureDir = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-extras-"));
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
});

afterAll(async () => {
  await db?.drop();
  if (pictureDir) fs.rmSync(pictureDir, { recursive: true, force: true });
});

describe("a link on a comment", () => {
  it("is kept as written with its words, who added it and when, and a thread line with its address", async () => {
    const c = await newComment(owner);
    const after = await linked(dev, c.number, "https://www.figma.com/design/abc/Checkout?node-id=12-4", "  Checkout frame  ");
    expect(after.extras).toHaveLength(1);
    expect(after.extras[0]).toMatchObject({ kind: "link", url: "https://www.figma.com/design/abc/Checkout?node-id=12-4", label: "Checkout frame", width: null, height: null, by: { name: "Dele Developer" } });
    expect(after.thread.at(-1)).toMatchObject({ type: "extra_added", by: { name: "Dele Developer" }, text: "https://www.figma.com/design/abc/Checkout?node-id=12-4" });
    const plain = await linked(dev, c.number, "http://docs.example.com/spec", "   ");
    expect(plain.extras.map((x) => [x.url, x.label])).toEqual([
      ["https://www.figma.com/design/abc/Checkout?node-id=12-4", "Checkout frame"],
      ["http://docs.example.com/spec", null],
    ]);
    expect(Date.parse(plain.updated_at)).toBeGreaterThanOrEqual(Date.parse(c.updated_at));
  });

  it("takes only http and https addresses, in full, and says why", async () => {
    const c = await newComment(owner);
    for (const url of ["javascript:alert(1)", "ftp://files.example.com/a.png", "www.example.com", "not a link", ""]) {
      expect(await refusal(await link(dev, c.number, url), 400), url).toMatch(/^The link was not added\. .*http:\/\/ or https:\/\//);
    }
    expect(await refusal(await link(dev, c.number, `https://example.com/${"a".repeat(2000)}`), 400)).toMatch(/^The link was not added\./);
    expect(await refusal(await link(dev, c.number, "https://example.com", "w".repeat(121)), 400)).toMatch(/^The link was not added\./);
    expect(commentSchema.parse(await (await send(owner, "GET", `/api/comments/${c.number}`)).json()).extras).toEqual([]);
  });

  it("is in the brief, as written, for an agent to read", async () => {
    const c = await newComment(owner);
    await linked(dev, c.number, "https://tickets.example.com/T-42", "Ticket");
    await imaged(dev, c.number);
    const brief = await (await send(owner, "GET", `/api/comments/${c.number}/brief`)).text();
    expect(brief).toContain("Links added to it:\n- `https://tickets.example.com/T-42`, `Ticket`");
    expect(brief).toContain("An image was added to it; see it in Pinpoint's inbox.");
    expect(brief).toContain("added a link: `https://tickets.example.com/T-42`.");
    expect(brief).toContain("added an image.");
  });
});

describe("an image on a comment", () => {
  it("is sent to a short-lived address, kept with its size, and seen through another", async () => {
    const c = await newComment(owner);
    const after = await imaged(dev, c.number, 80);
    const extra = after.extras[0]!;
    expect(extra).toMatchObject({ kind: "image", url: null, label: null, width: 640, height: 400, by: { name: "Dele Developer" } });
    expect(after.thread.at(-1)).toMatchObject({ type: "extra_added", text: null });
    const ticket = fileTicketSchema.parse(await (await send(owner, "GET", `/api/extras/${extra.id}`)).json());
    const seen = await app.request(new URL(ticket.url).pathname);
    expect(seen.status).toBe(200);
    expect(seen.headers.get("content-type")).toBe("image/webp");
    expect(new Uint8Array(await seen.arrayBuffer())).toEqual(webp(80));
    // A made-up address is not one the server gave out.
    expect((await app.request("/files/extras/nonsense")).status).toBe(403);
  });

  it("checks the bytes against what was announced, and that they are WebP", async () => {
    const c = await newComment(owner);
    const ticket = uploadTicketSchema.parse(await (await askImage(dev, c.number)).json());
    expect(await refusal(await put(ticket.upload_url, webp(63)), 400)).toBe("The image is 63 bytes; 64 were announced.");
    expect(await refusal(await put(ticket.upload_url, new Uint8Array(64)), 400)).toBe("The image is not a WebP image.");
    expect(await refusal(await askImage(dev, c.number, { width: 1601 }), 400)).toMatch(/^The image was not added\./);
    expect(await refusal(await askImage(dev, c.number, { bytes: 1024 * 1024 + 1 }), 400)).toMatch(/^The image was not added\./);
    expect(await refusal(await askImage(dev, c.number, { content_type: "image/png" }), 400)).toMatch(/^The image was not added\./);
    expect(commentSchema.parse(await (await send(owner, "GET", `/api/comments/${c.number}`)).json()).extras).toEqual([]);
  });

  it("has its own kind of upload address: a picture's does not add an image, nor an image's a picture", async () => {
    const c = await newComment(owner);
    const forImage = uploadTicketSchema.parse(await (await askImage(dev, c.number)).json());
    const imageTicket = new URL(forImage.upload_url).pathname.split("/").at(-1)!;
    expect(await refusal(await app.request(`/api/uploads/${imageTicket}`, { method: "PUT", body: webp(64) }), 403)).toBe("This is not an upload address for a picture.");
    const forPicture = uploadTicketSchema.parse(await (await send(owner, "POST", "/api/uploads", { comment: c.number, kind: "close_up", width: 200, height: 80, bytes: 64, mixed: false, content_type: "image/webp" })).json());
    const pictureTicket = new URL(forPicture.upload_url).pathname.split("/").at(-1)!;
    expect(await refusal(await app.request(`/api/uploads/extras/${pictureTicket}`, { method: "PUT", body: webp(64) }), 403)).toBe("This is not an upload address for an image.");
    const now = commentSchema.parse(await (await send(owner, "GET", `/api/comments/${c.number}`)).json());
    expect({ extras: now.extras, pictures: now.pictures }).toEqual({ extras: [], pictures: [] });
  });

  it("counts toward the project's space, and is refused when the space is used up", async () => {
    const before = await db.store.spaceUsed((await db.store.findProject("sample"))!.id);
    const c = await newComment(owner);
    await imaged(dev, c.number, 100);
    const used = await db.store.spaceUsed((await db.store.findProject("sample"))!.id);
    expect(used - before).toBe(100);
    await setLimits("sample", { space_limit_bytes: used + 50 });
    try {
      expect(await refusal(await askImage(dev, c.number, { bytes: 64 }), 409)).toBe("The image was not added: SAMPLE has used all its space. A link to where it already lives works instead.");
    } finally {
      await setLimits("sample", { space_limit_bytes: 1024 * 1024 * 1024 });
    }
  });
});

describe("the project's most extras on one comment", () => {
  it("stops links and images at the limit, before an image is sent and when it is kept", async () => {
    const c = await newComment(owner);
    await setLimits("sample", { extras_most: 2 });
    try {
      await linked(dev, c.number, "https://a.example.com");
      // Asked while there is room; another fills it before the bytes arrive.
      const late = uploadTicketSchema.parse(await (await askImage(dev, c.number)).json());
      await linked(dev, c.number, "https://b.example.com");
      expect(await refusal(await put(late.upload_url, webp(64)), 409)).toBe(`${c.number} has 2 links and images, the most SAMPLE allows on one comment.`);
      expect(await refusal(await link(dev, c.number, "https://c.example.com"), 409)).toBe(`${c.number} has 2 links and images, the most SAMPLE allows on one comment.`);
      expect(await refusal(await askImage(dev, c.number), 409)).toBe(`${c.number} has 2 links and images, the most SAMPLE allows on one comment.`);
      expect(commentSchema.parse(await (await send(owner, "GET", `/api/comments/${c.number}`)).json()).extras).toHaveLength(2);
      // The refused image's file was not kept.
      const folder = path.join(pictureDir, "sample", c.number.split("-")[1]!);
      expect(fs.existsSync(folder) ? fs.readdirSync(folder) : []).toEqual([]);
      await setLimits("sample", { extras_most: 0 });
      const other = await newComment(owner);
      expect(await refusal(await link(dev, other.number, "https://a.example.com"), 409)).toBe("SAMPLE does not take links or images on its comments.");
    } finally {
      await setLimits("sample", { extras_most: 5 });
    }
  });

  it("lets only as many as the limit in when many are added at the same moment", async () => {
    const c = await newComment(owner);
    await setLimits("sample", { extras_most: 3 });
    try {
      const all = await Promise.all(Array.from({ length: 10 }, (_, n) => link(n % 2 ? dev : owner, c.number, `https://example.com/${n}`)));
      expect(all.filter((r) => r.status === 201)).toHaveLength(3);
      expect(all.filter((r) => r.status === 409)).toHaveLength(7);
      expect(commentSchema.parse(await (await send(owner, "GET", `/api/comments/${c.number}`)).json()).extras).toHaveLength(3);
    } finally {
      await setLimits("sample", { extras_most: 5 });
    }
  });

  it("is 5 for a new project, set in the settings from 0 to 20, and written in the record of changes", async () => {
    expect((await db.store.findProject("other"))!.limits.extras_most).toBe(5);
    const project = (await db.store.findProject("sample"))!;
    const base = { name: project.name, allowed_origins: project.allowedOrigins, shared_folders: [] };
    try {
      expect((await send(owner, "PUT", "/api/projects/sample/settings", { ...base, limits: { ...project.limits, extras_most: 21 } })).status).toBe(400);
      expect((await send(owner, "PUT", "/api/projects/sample/settings", { ...base, limits: { ...project.limits, extras_most: -1 } })).status).toBe(400);
      const good = await send(owner, "PUT", "/api/projects/sample/settings", { ...base, limits: { ...project.limits, extras_most: 0 } });
      expect(good.status, await good.clone().text()).toBe(200);
      expect((await db.store.findProject("sample"))!.limits.extras_most).toBe(0);
      // The inbox learns it from the project's access answer, to offer adding only while there is room.
      expect(((await (await send(dev, "GET", "/api/projects/sample/access")).json()) as { extras_most: number }).extras_most).toBe(0);
      const changes = changesSchema.parse(await (await send(owner, "GET", "/api/projects/sample/changes")).json());
      expect(JSON.stringify(changes.items[0])).toMatch(/most extras/);
    } finally {
      await setLimits("sample", { extras_most: 5 });
    }
  });
});

describe("who may add and see extras", () => {
  it("needs `reply` to add, and `view` to see an image", async () => {
    const c = await newComment(owner);
    const viewer = await someone("Vee Viewer");
    const made = await send(owner, "POST", "/api/projects/sample/roles", { name: "Looker", permissions: ["view"] });
    expect(made.status, await made.clone().text()).toBe(201);
    expect(await db.store.giveRole({ projectKey: "sample", personId: viewer.person.id, roleName: "Looker", by: owner.person.id })).toBe("given");
    expect(await refusal(await link(viewer, c.number, "https://a.example.com"), 403)).toMatch(/does not let you reply/);
    expect(await refusal(await askImage(viewer, c.number), 403)).toMatch(/does not let you reply/);
    const withImage = await imaged(dev, c.number);
    const id = withImage.extras[0]!.id;
    expect((await send(viewer, "GET", `/api/extras/${id}`)).status).toBe(200);
    const elsewhere = await withRole("Efe Elsewhere", "Developer", "other");
    expect((await send(elsewhere, "GET", `/api/extras/${id}`)).status).toBe(404);
    expect((await send(owner, "GET", `/api/extras/${crypto.randomUUID()}`)).status).toBe(404);
    // A link's id is not an image's.
    const withLink = await linked(dev, c.number, "https://b.example.com");
    expect((await send(owner, "GET", `/api/extras/${withLink.extras.find((x) => x.kind === "link")!.id}`)).status).toBe(404);
  });

  it("lets an agent add a link with its key, shown as its person's agent, as its thread line says", async () => {
    const c = await newComment(owner);
    const key = await send(dev, "POST", "/api/projects/sample/keys", { name: "Agent key", role: "Agent", ends_in_days: null });
    expect(key.status, await key.clone().text()).toBe(201);
    const { token } = keyMadeSchema.parse(await key.json());
    const after = await linked({ token }, c.number, "https://ci.example.com/run/7");
    expect(after.extras[0]!.by).toEqual({ name: "Dele's agent" });
    expect(after.thread.at(-1)!.by).toEqual({ name: "Dele's agent" });
  });
});
