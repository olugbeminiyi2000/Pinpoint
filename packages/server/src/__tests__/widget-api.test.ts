import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { WIDGET_TOKEN_PATTERN, apiErrorSchema, changesSchema, commentSchema, reviewLaunchSchema, uploadTicketSchema, widgetTokenSchema, type Comment } from "@pinpointjs/shared";
import { exampleNewComment } from "@pinpointjs/shared/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeApp, type PinpointApp } from "../api/app";
import { SESSION_COOKIE } from "../auth/auth-routes";
import { SetupCode } from "../auth/setup-code";
import { newToken, tokenHash } from "../auth/tokens";
import { DiskStorage } from "../pictures/disk-storage";
import { seedProjects } from "../seed/seed-projects";
import type { PersonRecord } from "../store/store";
import { freshStore, type StoreUnderTest } from "./store-under-test";

const SERVER = "http://localhost:3475";
const DAY_MS = 86_400_000;
const APP = "http://localhost:3461";

let db: StoreUnderTest;
let app: PinpointApp;
let owner: Someone;
let clock = Date.now();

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

function fromPage(token: string, method: string, pathname: string, body?: unknown, origin: string | null = APP) {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (origin !== null) headers.Origin = origin;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return app.request(pathname, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}

async function refusal(response: Response, status: number): Promise<string> {
  const text = await response.text();
  expect(response.status, text).toBe(status);
  return apiErrorSchema.parse(JSON.parse(text)).error.message;
}

async function signIn(who: Someone, project = "sample", origin = APP) {
  const made = await send(who, "POST", "/api/widget-token", { project, origin });
  expect(made.status, await made.clone().text()).toBe(201);
  return widgetTokenSchema.parse(await made.json());
}

async function newComment(who: Someone, kind: "question" | "bug" = "bug"): Promise<Comment> {
  const made = await send(who, "POST", "/api/projects/sample/comments", exampleNewComment({ client_id: crypto.randomUUID(), kind }));
  expect(made.status, await made.clone().text()).toBe(201);
  return commentSchema.parse(await made.json());
}

const commentNow = async (number: string) => commentSchema.parse(await (await send(owner, "GET", `/api/comments/${number}`)).json());

beforeAll(async () => {
  db = await freshStore();
  await seedProjects(db.store);
  await db.store.saveProject({ key: "other", name: "Other app", allowedOrigins: [], sharedFolders: [] });
  const local = await db.store.savePerson("reviewer@localhost", "Local reviewer");
  const agent = await db.store.savePerson("agent@localhost", "Agent");
  const nowhere = path.join(os.tmpdir(), "pinpoint-no-pictures");
  app = makeApp({
    mode: "team",
    setupCode: new SetupCode(null),
    store: db.store,
    pictures: new DiskStorage(nowhere),
    secret: crypto.randomBytes(32),
    publicUrl: SERVER,
    widgetDir: nowhere,
    author: local,
    agent,
    now: () => clock,
  });
  const made = await db.store.createFirstOwner({ email: "owner@example.com", name: "Olu Owner", passwordHash: "hash" });
  if (!("person" in made)) throw new Error("no owner");
  const cookie = newToken();
  await db.store.createSession(made.person.id, tokenHash(cookie), new Date(Date.now() + 86_400_000));
  owner = { person: made.person, cookie };
});

beforeEach(() => {
  clock = Date.now();
});

afterAll(async () => {
  await db?.drop();
});

describe("signing the widget in", () => {
  it("gives a person on the project a token for one of its addresses, kept only as a hash", async () => {
    const dev = await withRole("Wendy Widget", "Developer");
    const made = await signIn(dev);
    expect(made.token).toMatch(WIDGET_TOKEN_PATTERN);
    expect(made.project).toEqual({ key: "sample", name: expect.any(String) });
    expect(made.person.name).toBe("Wendy Widget");
    expect(new Date(made.expires_at).getTime()).toBe(clock + 30 * DAY_MS);
    expect(await db.arrange.widgetTokens(dev.person.id)).toEqual([{ token_hash: tokenHash(made.token), origin: APP }]);
  });

  it("refuses an address the project does not list, a project one is not on, and anyone not signed in", async () => {
    const dev = await withRole("Picky Pat", "Developer");
    expect(await refusal(await send(dev, "POST", "/api/widget-token", { project: "sample", origin: "http://evil.example" }), 403)).toMatch(/^http:\/\/evil\.example is not one of the addresses/);
    expect(await refusal(await send(dev, "POST", "/api/widget-token", { project: "other", origin: APP }), 404)).toMatch(/^You are not on a project with that key/);
    expect(await refusal(await send(dev, "POST", "/api/widget-token", { project: "nowhere", origin: APP }), 404)).toMatch(/^You are not on a project with that key/);
    const out = await app.request("/api/widget-token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project: "sample", origin: APP }) });
    expect(out.status).toBe(401);
  });

  it("lets the app's page send the token across sites", async () => {
    const asked = await app.request("/api/projects/sample", { method: "OPTIONS", headers: { Origin: APP, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization,content-type" } });
    expect(asked.headers.get("Access-Control-Allow-Origin")).toBe(APP);
    expect(asked.headers.get("Access-Control-Allow-Headers")?.toLowerCase()).toContain("authorization");
  });
});

describe("starting a review from the inbox", () => {
  const path = "/api/projects/sample/reviews";
  async function start(who: Someone) {
    const response = await send(who, "POST", path, APP);
    expect(response.status, await response.clone().text()).toBe(201);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const launch = reviewLaunchSchema.parse(await response.json());
    expect(launch.origin).toBe(APP);
    expect(launch.code).toBeTruthy();
    return launch.code!;
  }
  function redeem(code: string, origin = APP, project = "sample") {
    return app.request("/api/reviews/exchange?project=" + project, {
      method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(code),
    });
  }

  it("only lets a signed-in project member launch a registered address from the inbox", async () => {
    expect((await app.request(path, { method: "POST" })).status).toBe(401);
    expect((await send(await someone("Uninvited"), "POST", path, APP)).status).toBe(404);
    expect((await send(owner, "POST", path, "https://unknown.example")).status).toBe(403);
    expect((await fromPage((await signIn(owner)).token, "POST", path, APP)).status).toBe(403);
  });

  it("exchanges a code once for its project and address, with eight hours of review access", async () => {
    const code = await start(await withRole("Review Rita", "Reviewer"));
    expect((await redeem(code, "http://127.0.0.1:3461")).status).toBe(401);
    expect((await redeem(code, APP, "other")).status).toBe(401);
    const attempts = await Promise.all([redeem(code), redeem(code)]);
    expect(attempts.map((result) => result.status).sort()).toEqual([201, 401]);
    const success = attempts.find((response) => response.ok)!;
    expect(success.headers.get("Cache-Control")).toBe("no-store");
    const result = await success.json() as { token: string; name: string; expires_at: string };
    expect(result.name).toBe("Review Rita");
    expect(result.token).toMatch(WIDGET_TOKEN_PATTERN);
    expect(Date.parse(result.expires_at)).toBe(clock + DAY_MS / 3);
    expect((await fromPage(result.token, "GET", "/api/projects/sample")).status).toBe(200);
    clock += DAY_MS / 3;
    expect((await fromPage(result.token, "GET", "/api/projects/sample")).status).toBe(401);
  });

  it("rejects expired links and rechecks access at redemption", async () => {
    const left = await withRole("Former reviewer", "Reviewer");
    const disabled = await withRole("Disabled reviewer", "Reviewer");
    const first = await start(left);
    const second = await start(disabled);
    await db.arrange.dropMembership(left.person.id);
    await db.arrange.turnOffPerson(disabled.person.id);
    expect((await redeem(first)).status).toBe(401);
    expect((await redeem(second)).status).toBe(401);
    const expired = await start(owner);
    clock += 60_000;
    expect((await redeem(expired)).status).toBe(401);
  });
});

describe("the widget signed in", () => {
  it("saves standalone feedback without a source id and still enforces the registered origin", async () => {
    const dev = await withRole("Standalone Sam", "Reviewer");
    const { token } = await signIn(dev);
    const data = exampleNewComment({ client_id: crypto.randomUUID(), environment: "demo", commit: null });
    data.anchor = { ...data.anchor, pp_id: null, usage_chain: [], fiber_found: false };
    const made = await fromPage(token, "POST", "/api/projects/sample/comments", data);
    expect(made.status, await made.clone().text()).toBe(201);
    const comment = commentSchema.parse(await made.json());
    expect(comment.anchor.pp_id).toBeNull();
    expect(comment.code_location.source).toBe("none");
    expect(comment.author.name).toBe("Standalone Sam");
    expect((await fromPage(token, "POST", "/api/projects/sample/comments", data, "https://unregistered.example")).status).toBe(401);
    expect((await app.request("/api/projects/sample/comments", { method: "POST", headers: { Origin: APP, "Content-Type": "application/json" }, body: JSON.stringify(data) })).status).toBe(401);
  });
  it("reads the project and sends comments as its person, not as an agent", async () => {
    const dev = await withRole("Cora Comments", "Developer");
    const { token } = await signIn(dev);
    expect((await fromPage(token, "GET", "/api/projects/sample")).status).toBe(200);
    const made = await fromPage(token, "POST", "/api/projects/sample/comments", exampleNewComment({ client_id: crypto.randomUUID() }));
    expect(made.status, await made.clone().text()).toBe(201);
    const comment = commentSchema.parse(await made.json());
    expect((await commentNow(comment.number)).author.name).toBe("Cora Comments");
    const back = await fromPage(token, "GET", `/api/comments/${comment.number}`);
    expect(back.status, await back.clone().text()).toBe(200);
  });

  it("is decided by the token alone, even when the browser also sends the inbox's cookie", async () => {
    const dev = await withRole("Cookie Cal", "Developer");
    const { token } = await signIn(dev);
    const made = await app.request("/api/projects/sample/comments", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, Origin: APP, Cookie: `${SESSION_COOKIE}=${dev.cookie}`, "Content-Type": "application/json" },
      body: JSON.stringify(exampleNewComment({ client_id: crypto.randomUUID() })),
    });
    expect(made.status, await made.clone().text()).toBe(201);
    const forged = await app.request("/api/projects/sample/comments", {
      method: "POST",
      headers: { Origin: APP, Cookie: `${SESSION_COOKIE}=${dev.cookie}`, "Content-Type": "application/json" },
      body: JSON.stringify(exampleNewComment({ client_id: crypto.randomUUID() })),
    });
    expect(await refusal(forged, 403)).toBe("This request came from another site's page, so it was not carried out.");
  });

  it("sends the comment's pictures, even when the browser also sends the inbox's cookie", async () => {
    const dev = await withRole("Picture Pim", "Developer");
    const { token } = await signIn(dev);
    const comment = commentSchema.parse(await (await fromPage(token, "POST", "/api/projects/sample/comments", exampleNewComment({ client_id: crypto.randomUUID() }))).json());
    const asked = await fromPage(token, "POST", "/api/uploads", { comment: comment.number, kind: "close_up", width: 200, height: 80, bytes: 64, mixed: false, content_type: "image/webp" });
    expect(asked.status, await asked.clone().text()).toBe(201);
    const ticket = uploadTicketSchema.parse(await asked.json());
    const bytes = new Uint8Array(64);
    bytes.set(new TextEncoder().encode("RIFF"), 0);
    bytes.set(new TextEncoder().encode("WEBP"), 8);
    const stored = await app.request(new URL(ticket.upload_url).pathname, { method: "PUT", headers: { "Content-Type": "image/webp", Origin: APP, Cookie: `${SESSION_COOKIE}=${dev.cookie}` }, body: bytes });
    expect(stored.status, await stored.clone().text()).toBe(201);
  });

  it("works only from the project's own addresses, so a copied token does nothing elsewhere", async () => {
    const dev = await withRole("Origin Ola", "Developer");
    const { token } = await signIn(dev);
    expect(await refusal(await fromPage(token, "GET", "/api/projects/sample", undefined, "http://evil.example"), 401)).toMatch(/is not one of sample's addresses/);
    expect(await refusal(await fromPage(token, "GET", "/api/projects/sample", undefined, null), 401)).toMatch(/is not one of sample's addresses/);
    expect((await fromPage(token, "GET", "/api/projects/sample", undefined, "http://127.0.0.1:3461")).status).toBe(200);
  });

  it("works on its own project only, does what its person may, and never manages or acts as an Owner", async () => {
    const reviewer = await withRole("Rhea Reviewer", "Reviewer");
    const { token } = await signIn(reviewer);
    expect(await refusal(await fromPage(token, "GET", "/api/projects/other"), 404)).toBe("Nothing here for this sign-in: it works on the project sample only.");
    const forWidget = async (response: Response) => expect(await refusal(response, 403)).toBe("The widget cannot do this: it is done in the inbox.");
    await forWidget(await fromPage(token, "GET", "/api/projects"));
    await forWidget(await fromPage(token, "GET", "/api/projects/sample/keys"));
    const comment = await newComment(owner);
    expect((await fromPage(token, "POST", `/api/comments/${comment.number}/status`, { action: "claim" })).status).toBe(403);

    const { token: owners } = await signIn(owner);
    await forWidget(await fromPage(owners, "POST", "/api/projects", { name: "New", key: "new", allowed_origins: ["http://localhost:1"], shared_folders: [] }));
    expect((await fromPage(owners, "GET", "/api/projects/sample/people")).status).toBe(403);
    expect((await fromPage(owners, "PUT", "/api/projects/sample/settings", { name: "Renamed", allowed_origins: [APP], shared_folders: [] })).status).toBe(403);
  });
});

describe("when the widget is signed out", () => {
  const read = (token: string) => fromPage(token, "GET", "/api/projects/sample");

  it("signs out from the widget itself, and that sign-in only", async () => {
    const dev = await withRole("Leaving Liv", "Developer");
    const first = await signIn(dev);
    const second = await signIn(dev);
    expect((await fromPage(first.token, "DELETE", "/api/projects/sample/widget-token")).status).toBe(204);
    expect(await refusal(await read(first.token), 401)).toMatch(/^You were signed out of Pinpoint on this page\./);
    expect((await read(second.token)).status).toBe(200);
    expect(await refusal(await send(dev, "DELETE", "/api/projects/sample/widget-token"), 400)).toMatch(/^This is the widget's own sign out/);
  });

  it("runs out after 30 days", async () => {
    const dev = await withRole("Thirty Theo", "Developer");
    const { token } = await signIn(dev);
    clock += 30 * DAY_MS;
    expect(await refusal(await read(token), 401)).toMatch(/^Your Pinpoint sign-in on this page ran out\./);
  });

  it("stops when its person is removed, and stays off if they come back", async () => {
    const dev = await withRole("Gone Gwen", "Developer");
    const { token } = await signIn(dev);
    expect((await send(owner, "DELETE", `/api/projects/sample/people/${dev.person.id}`)).status).toBe(204);
    expect(await refusal(await read(token), 401)).toMatch(/^You were signed out/);
    await db.store.giveRole({ projectKey: "sample", personId: dev.person.id, roleName: "Developer", by: owner.person.id });
    expect((await read(token)).status).toBe(401);
  });

  it("stops when its person is no longer on the project however that came about, or is turned off", async () => {
    const left = await withRole("Quiet Quill", "Developer");
    const away = await signIn(left);
    await db.arrange.dropMembership(left.person.id);
    expect(await refusal(await read(away.token), 401)).toBe("You are no longer on sample. Ask one of its Admins to invite you again.");
    const off = await withRole("Off Otto", "Developer");
    const theirs = await signIn(off);
    await db.arrange.turnOffPerson(off.person.id);
    expect(await refusal(await read(theirs.token), 401)).toBe("This account can no longer sign in to Pinpoint.");
  });

  it("stops when its person's password is reset", async () => {
    const dev = await withRole("Reset Rosa", "Developer");
    const { token } = await signIn(dev);
    const link = newToken();
    await db.store.createPasswordReset(dev.person.id, tokenHash(link), new Date(Date.now() + DAY_MS), owner.person.id);
    expect(await db.store.usePasswordReset(tokenHash(link), "new-hash")).toBe(true);
    expect(await refusal(await read(token), 401)).toMatch(/^You were signed out/);
  });

  it("is signed out on every page by those with `people`, and recorded", async () => {
    const dev = await withRole("Busy Bo", "Developer");
    const one = await signIn(dev);
    const two = await signIn(dev, "sample", "http://127.0.0.1:3461");
    const other = await withRole("Plain Pia", "Developer");
    expect((await send(other, "DELETE", `/api/projects/sample/people/${dev.person.id}/widget`)).status).toBe(403);
    const ended = await send(owner, "DELETE", `/api/projects/sample/people/${dev.person.id}/widget`);
    expect(await ended.json()).toEqual({ ended: 2 });
    expect((await read(one.token)).status).toBe(401);
    expect((await fromPage(two.token, "GET", "/api/projects/sample", undefined, "http://127.0.0.1:3461")).status).toBe(401);
    const record = changesSchema.parse(await (await send(owner, "GET", "/api/projects/sample/changes?limit=10")).json());
    expect(record.items[0]).toMatchObject({ what: "widget_signed_out", about: { name: "Busy Bo" } });
    expect(await (await send(owner, "DELETE", `/api/projects/sample/people/${dev.person.id}/widget`)).json()).toEqual({ ended: 0 });
  });

  it("is signed out by another only within the four limits", async () => {
    const admin = await withRole("Ada Admin", "Admin");
    const ownerSignIn = await signIn(owner);
    const otherAdmin = await withRole("Abe Admin", "Admin");
    expect(await refusal(await send(admin, "DELETE", `/api/projects/sample/people/${owner.person.id}/widget`), 404)).toBe("This person is not on the project.");
    expect(await refusal(await send(admin, "DELETE", `/api/projects/sample/people/${otherAdmin.person.id}/widget`), 403)).toBe("Only an Owner may change or remove an Admin.");
    expect(await refusal(await send(admin, "DELETE", `/api/projects/sample/people/${admin.person.id}/widget`), 403)).toMatch(/^You cannot change your own role/);
    expect(await refusal(await send(admin, "DELETE", "/api/projects/sample/people/nobody/widget"), 404)).toBe("This person is not on the project.");
    expect((await read(ownerSignIn.token)).status).toBe(200);
  });

  it("is not a key: a bad one is refused as a widget sign-in", async () => {
    expect(await refusal(await read("ppw_short"), 401)).toMatch(/^This sign-in is not one Pinpoint made\./);
  });
});
