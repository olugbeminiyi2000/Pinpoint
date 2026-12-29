// Signing in (design.md 11, M3 step 1): team mode's first Owner, sign-in and sign-out, slowing
// wrong tries, the session cookie, requests from other sites, the saved pages behind sign-in, the
// one-time password link and the server machine's commands. Against a real database, like every
// server test. Local mode's answers are checked here too, so it stays as it was.
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PERMISSIONS, apiErrorSchema, authStateSchema, commentSchema, projectCardsSchema, signedInPersonSchema } from "@pinpointjs/shared";
import { exampleNewComment } from "@pinpointjs/shared/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ACTING_AS_HEADER, makeApp, type PinpointApp } from "../api/app";
import { SESSION_COOKIE } from "../auth/auth-routes";
import { SetupCode } from "../auth/setup-code";
import { makeOwner, resetPassword } from "../commands/people-commands";
import { DiskStorage } from "../pictures/disk-storage";
import { seedProjects } from "../seed/seed-projects";
import type { PersonRecord } from "../store/store";
import { freshStore, type StoreUnderTest } from "./store-under-test";

const SERVER = "http://localhost:3475";
const CODE = "ABCD-EFGH-JKMN";
const PASSWORD = "correct horse battery";

let db: StoreUnderTest;
let inboxDir: string;
let author: PersonRecord;
let agent: PersonRecord;
let clock = Date.now();

beforeAll(async () => {
  db = await freshStore();
  await seedProjects(db.store);
  author = await db.store.savePerson("reviewer@localhost", "Local reviewer");
  agent = await db.store.savePerson("agent@localhost", "Agent");
  inboxDir = await fs.mkdtemp(path.join(os.tmpdir(), "pinpoint-inbox-"));
  await fs.mkdir(path.join(inboxDir, "assets"));
  await fs.writeFile(path.join(inboxDir, "index.html"), "<!DOCTYPE html><title>Pinpoint</title>");
  await fs.writeFile(path.join(inboxDir, "assets", "app-1a2b.js"), "console.log(1)");
  await fs.writeFile(path.join(inboxDir, "theme.js"), "/* theme */");
  await fs.writeFile(path.join(inboxDir, "icon.svg"), "<svg/>");
  // A file the server must never hand out, though it is in the folder.
  await fs.writeFile(path.join(inboxDir, "assets", ".hidden.js"), "secret");
});

afterAll(async () => {
  await db?.drop();
  if (inboxDir) await fs.rm(inboxDir, { recursive: true, force: true });
});

function teamApp(code: string | null = null, publicUrl = SERVER): PinpointApp {
  const nowhere = path.join(os.tmpdir(), "pinpoint-no-pictures");
  return makeApp({
    mode: "team",
    setupCode: new SetupCode(code),
    inboxDir,
    addressOf: (c) => c.req.header("X-Test-Address") ?? "203.0.113.1",
    now: () => clock,
    store: db.store,
    pictures: new DiskStorage(nowhere),
    secret: crypto.randomBytes(32),
    publicUrl,
    widgetDir: nowhere,
    author,
    agent,
  });
}

type Options = { cookie?: string | undefined; origin?: string; address?: string; headers?: Record<string, string> };

function send(app: PinpointApp, method: string, pathname: string, body?: unknown, options: Options = {}) {
  const headers: Record<string, string> = { ...options.headers };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (options.cookie) headers.Cookie = `${SESSION_COOKIE}=${options.cookie}`;
  if (options.origin) headers.Origin = options.origin;
  if (options.address) headers["X-Test-Address"] = options.address;
  return app.request(pathname, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}

// The session cookie a response set, with its settings.
function sessionCookie(response: Response): { token: string; settings: string } {
  const line = response.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  expect(line, "a session cookie is set").toBeDefined();
  const [pair, ...settings] = line!.split(";").map((part) => part.trim());
  return { token: pair!.slice(SESSION_COOKIE.length + 1), settings: settings.join("; ") };
}

async function refused(response: Response, status: number, code: string): Promise<string> {
  expect(response.status, await response.clone().text()).toBe(status);
  const { error } = apiErrorSchema.parse(await response.json());
  expect(error.code).toBe(code);
  return error.message;
}

async function state(app: PinpointApp, cookie?: string) {
  return authStateSchema.parse(await (await send(app, "GET", "/api/auth/state", undefined, { cookie })).json());
}

// The first Owner, made once for the tests that need someone signed in.
let ownerApp: PinpointApp;
let ownerCookie: string;
const OWNER = { name: "Ada Lovelace", email: "ada@example.com" };

async function ensureOwner(): Promise<void> {
  if (ownerCookie) return;
  ownerApp = teamApp(CODE);
  const response = await send(ownerApp, "POST", "/api/auth/setup", { code: CODE, ...OWNER, password: PASSWORD });
  expect(response.status, await response.clone().text()).toBe(201);
  ownerCookie = sessionCookie(response).token;
}

beforeEach(() => {
  clock = Date.now();
});

describe("local mode (design.md 15)", () => {
  it("has no sign-in: the local person holds everything, and the sign-in routes are not there", async () => {
    const nowhere = path.join(os.tmpdir(), "pinpoint-no-pictures");
    const app = makeApp({ store: db.store, pictures: new DiskStorage(nowhere), secret: crypto.randomBytes(32), publicUrl: SERVER, widgetDir: nowhere, author, agent });
    const local = await state(app);
    expect(local).toEqual({ mode: "local", person: { id: author.id, name: author.name, email: author.email, owner: true }, needs_setup: false, appearance: { theme: "computer", accent: null, tint: false } });
    await refused(await send(app, "POST", "/api/auth/sign-in", { email: "a@b.co", password: "x" }), 404, "local_mode");
    expect((await send(app, "GET", "/api/projects/sample/comments")).status).toBe(200);
    expect((await send(app, "GET", "/saved/sample")).status).toBe(200);
  });
});

describe("a team server before anyone is set up", () => {
  it("offers setup, and lets nothing else in", async () => {
    const app = teamApp(CODE);
    expect(await state(app)).toEqual({ mode: "team", person: null, needs_setup: true });
    await refused(await send(app, "GET", "/api/projects/sample/comments"), 401, "signed_out");
    await refused(await send(app, "POST", "/api/projects/sample/comments", exampleNewComment()), 401, "signed_out");
    await refused(await send(app, "GET", "/api/projects"), 401, "signed_out");
    const saved = await send(app, "GET", "/saved/sample/SAMPLE-1");
    expect(saved.status).toBe(302);
    expect(saved.headers.get("Location")).toBe("/inbox/sign-in?next=%2Fsaved%2Fsample%2FSAMPLE-1");
    // What must work for anyone: the health check and the inbox's own files.
    expect((await send(app, "GET", "/health")).status).toBe(200);
    expect((await send(app, "GET", "/inbox/setup")).status).toBe(200);
  });

  it("refuses a wrong code, and a password too short, without setting anyone up", async () => {
    const app = teamApp(CODE);
    const wrong = await refused(await send(app, "POST", "/api/auth/setup", { code: "AAAA-BBBB-CCCC", ...OWNER, password: PASSWORD }), 400, "wrong_code");
    expect(wrong).toContain("server's log");
    const short = await refused(await send(app, "POST", "/api/auth/setup", { code: CODE, ...OWNER, password: "short" }), 400, "invalid");
    expect(short).toContain("at least 12 characters");
    expect(await db.store.hasOwner()).toBe(false);
  });

  it("slows a run of wrong codes", async () => {
    const app = teamApp(CODE);
    for (let i = 0; i < 20; i++) await send(app, "POST", "/api/auth/setup", { code: "AAAA-BBBB-CCCC", ...OWNER, password: PASSWORD }, { address: "198.51.100.9" });
    const slowed = await send(app, "POST", "/api/auth/setup", { code: CODE, ...OWNER, password: PASSWORD }, { address: "198.51.100.9" });
    await refused(slowed, 429, "slowed");
    expect(await db.store.hasOwner()).toBe(false);
  });
});

describe("setting up the first Owner (design.md 11.6)", () => {
  it("makes them an Owner, signs them in with a safe cookie, and keeps only hashes", async () => {
    const app = teamApp(CODE);
    // Typed by hand: small letters and no dashes still match.
    const response = await send(app, "POST", "/api/auth/setup", { code: "abcd efgh jkmn", ...OWNER, email: "  ADA@Example.com ", password: PASSWORD });
    expect(response.status, await response.clone().text()).toBe(201);
    const person = signedInPersonSchema.parse(await response.json());
    expect(person).toMatchObject({ name: OWNER.name, email: OWNER.email, owner: true });
    const cookie = sessionCookie(response);
    expect(cookie.settings).toContain("HttpOnly");
    expect(cookie.settings).toContain("SameSite=Lax");
    expect(cookie.settings).toContain("Path=/");
    expect(cookie.settings).not.toContain("Secure"); // http://localhost: a Secure cookie would never be sent
    ownerApp = app;
    ownerCookie = cookie.token;

    expect(await state(app, ownerCookie)).toEqual({ mode: "team", person, needs_setup: false, appearance: { theme: "computer", accent: null, tint: false } });
    expect((await db.store.findAccount(OWNER.email))!.passwordHash).toMatch(/^\$argon2id\$/);
    const sessions = await db.arrange.sessionHashes();
    expect(sessions).toContain(crypto.createHash("sha256").update(ownerCookie).digest("hex"));
    expect(sessions).not.toContain(ownerCookie);
  });

  it("is gone once someone is set up, even with the right code", async () => {
    await ensureOwner();
    const again = teamApp(CODE);
    await refused(await send(again, "POST", "/api/auth/setup", { code: CODE, name: "Eve", email: "eve@example.com", password: PASSWORD }), 409, "set_up");
    expect((await state(again)).needs_setup).toBe(false);
  });
});

// Each of these two needs a store with no Owner yet: one of their own, made in the setup hook, which
// has the setup's longer limit (vitest.config.ts), not inside the test.
describe("two setups at the same moment", () => {
  let other: StoreUnderTest;
  beforeAll(async () => {
    other = await freshStore();
    await seedProjects(other.store);
  });
  afterAll(async () => {
    await other.drop();
  });

  it("make exactly one Owner", async () => {
    const nowhere = path.join(os.tmpdir(), "pinpoint-no-pictures");
    const make = () => makeApp({ mode: "team", setupCode: new SetupCode(CODE), store: other.store, pictures: new DiskStorage(nowhere), secret: crypto.randomBytes(32), publicUrl: SERVER, widgetDir: nowhere, author, agent });
    const answers = await Promise.all(
      ["one", "two", "three", "four"].map((who) => send(make(), "POST", "/api/auth/setup", { code: CODE, name: who, email: `${who}@example.com`, password: PASSWORD })),
    );
    expect(answers.map((a) => a.status).sort()).toEqual([201, 409, 409, 409]);
    expect(await other.store.ownerCount()).toBe(1);
  });
});

describe("the store's first Owner, many at the same moment", () => {
  let other: StoreUnderTest;
  beforeAll(async () => {
    other = await freshStore();
    // Eight connections opened first, so no call waits for one while another finishes.
    await other.arrange.warmUp(8);
  });
  afterAll(async () => {
    await other.drop();
  });

  it("is made exactly once, however close together the calls come", async () => {
    // Called straight on the store, all at once: nothing in between spreads them out.
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) => other.store.createFirstOwner({ email: `owner${i}@example.com`, name: `Owner ${i}`, passwordHash: "hash" })),
    );
    expect(results.filter((r) => "person" in r)).toHaveLength(1);
    expect(results.filter((r) => "refused" in r && r.refused === "owner_exists")).toHaveLength(7);
  });
});

describe("signed in", () => {
  it("the API answers, and what they do is theirs, whatever header is sent", async () => {
    await ensureOwner();
    const made = await send(ownerApp, "POST", "/api/projects/sample/comments", exampleNewComment({ client_id: crypto.randomUUID() }), { cookie: ownerCookie, origin: SERVER });
    expect(made.status, await made.clone().text()).toBe(201);
    const comment = commentSchema.parse(await made.json());
    expect(comment.author.name).toBe(OWNER.name);
    // The local agent's header means nothing in team mode: the reply is the signed-in person's.
    const reply = await send(ownerApp, "POST", `/api/comments/${comment.number}/replies`, { text: "Looking at it." }, { cookie: ownerCookie, origin: SERVER, headers: { [ACTING_AS_HEADER]: "agent" } });
    const thread = commentSchema.parse(await reply.json()).thread;
    expect(thread.at(-1)).toMatchObject({ type: "reply", by: { name: OWNER.name } });
    const cards = projectCardsSchema.parse(await (await send(ownerApp, "GET", "/api/projects", undefined, { cookie: ownerCookie })).json());
    expect(cards.items).toContainEqual({ key: "sample", name: expect.any(String), comments: 1, for_me: 0, waiting: 1, in_progress: 0, fixed: 0, done: 0, last_comment_at: comment.created_at, role: "Owner", permissions: [...PERMISSIONS], app_address: expect.any(String) });
    expect((await send(ownerApp, "GET", "/saved/sample", undefined, { cookie: ownerCookie })).status).toBe(200);
  });

  it("refuses a change sent from another site's page, and takes one from Pinpoint's own", async () => {
    await ensureOwner();
    const body = exampleNewComment({ client_id: crypto.randomUUID() });
    await refused(await send(ownerApp, "POST", "/api/projects/sample/comments", body, { cookie: ownerCookie, origin: "https://evil.example" }), 403, "wrong_site");
    // Reached as 127.0.0.1 rather than localhost: the browser says so in both Origin and Host.
    const sameHost = await send(ownerApp, "POST", "/api/projects/sample/comments", body, { cookie: ownerCookie, origin: "http://127.0.0.1:3475", headers: { Host: "127.0.0.1:3475" } });
    expect(sameHost.status, await sameHost.clone().text()).toBe(201);
    // Signing someone in from another site's page is refused too.
    await refused(await send(ownerApp, "POST", "/api/auth/sign-in", { email: OWNER.email, password: PASSWORD }, { origin: "https://evil.example" }), 403, "wrong_site");
  });

  it("a made-up or ended session signs nobody in", async () => {
    await ensureOwner();
    await refused(await send(ownerApp, "GET", "/api/projects", undefined, { cookie: "x".repeat(43) }), 401, "signed_out");
    const signIn = await send(ownerApp, "POST", "/api/auth/sign-in", { email: OWNER.email, password: PASSWORD });
    const token = sessionCookie(signIn).token;
    await db.arrange.expireSession(crypto.createHash("sha256").update(token).digest("hex"));
    await refused(await send(ownerApp, "GET", "/api/projects", undefined, { cookie: token }), 401, "signed_out");
  });
});

describe("signing in and out", () => {
  beforeAll(async () => {
    await ensureOwner();
  });

  it("signs in with the right password, in any case of email, and out again", async () => {
    const response = await send(ownerApp, "POST", "/api/auth/sign-in", { email: "Ada@EXAMPLE.com", password: PASSWORD }, { address: "192.0.2.10" });
    expect(response.status).toBe(200);
    const token = sessionCookie(response).token;
    expect((await state(ownerApp, token)).person?.email).toBe(OWNER.email);
    const out = await send(ownerApp, "POST", "/api/auth/sign-out", undefined, { cookie: token, origin: SERVER });
    expect(out.status).toBe(204);
    expect(out.headers.getSetCookie().join()).toMatch(new RegExp(`${SESSION_COOKIE}=;.*Max-Age=0`));
    expect((await state(ownerApp, token)).person).toBeNull();
  });

  it("answers a wrong password and an unknown email with the same words", async () => {
    const wrong = await refused(await send(ownerApp, "POST", "/api/auth/sign-in", { email: OWNER.email, password: "not the password" }, { address: "192.0.2.11" }), 401, "wrong_password");
    const nobody = await refused(await send(ownerApp, "POST", "/api/auth/sign-in", { email: "nobody@example.com", password: "not the password" }, { address: "192.0.2.11" }), 401, "wrong_password");
    expect(nobody).toBe(wrong);
  });

  it("slows an email after five wrong tries, even for the right password, then lets it in after the wait", async () => {
    const email = "slow@example.com";
    await db.store.savePerson(email, "Slow");
    await db.arrange.setPasswordHash(email, (await db.store.findAccount(OWNER.email))!.passwordHash);
    for (let i = 0; i < 5; i++) {
      await refused(await send(ownerApp, "POST", "/api/auth/sign-in", { email, password: "wrong wrong" }, { address: `192.0.2.${20 + i}` }), 401, "wrong_password");
    }
    const slowed = await send(ownerApp, "POST", "/api/auth/sign-in", { email, password: PASSWORD }, { address: "192.0.2.30" });
    expect(await refused(slowed, 429, "slowed")).toContain("Wait 30 seconds");
    expect(slowed.headers.get("Retry-After")).toBe("30");
    clock += 31_000;
    expect((await send(ownerApp, "POST", "/api/auth/sign-in", { email, password: PASSWORD }, { address: "192.0.2.30" })).status).toBe(200);
  });

  it("slows one address trying many emails", async () => {
    for (let i = 0; i < 20; i++) await send(ownerApp, "POST", "/api/auth/sign-in", { email: `guess${i}@example.com`, password: "wrong wrong" }, { address: "192.0.2.99" });
    await refused(await send(ownerApp, "POST", "/api/auth/sign-in", { email: OWNER.email, password: PASSWORD }, { address: "192.0.2.99" }), 429, "slowed");
    expect((await send(ownerApp, "POST", "/api/auth/sign-in", { email: OWNER.email, password: PASSWORD }, { address: "192.0.2.100" })).status).toBe(200);
  });

  it("a removed person cannot sign in, and their sessions stop working", async () => {
    const email = "gone@example.com";
    const gone = await db.store.savePerson(email, "Gone");
    await db.arrange.setPasswordHash(email, (await db.store.findAccount(OWNER.email))!.passwordHash);
    const token = sessionCookie(await send(ownerApp, "POST", "/api/auth/sign-in", { email, password: PASSWORD }, { address: "192.0.2.40" })).token;
    await db.arrange.turnOffPerson(gone.id);
    await refused(await send(ownerApp, "GET", "/api/projects", undefined, { cookie: token }), 401, "signed_out");
    await refused(await send(ownerApp, "POST", "/api/auth/sign-in", { email, password: PASSWORD }, { address: "192.0.2.40" }), 401, "wrong_password");
  });

  it("marks the cookie Secure when the server is reached over HTTPS", async () => {
    const app = teamApp(null, "https://pinpoint.example.com");
    const response = await send(app, "POST", "/api/auth/sign-in", { email: OWNER.email, password: PASSWORD }, { address: "192.0.2.50" });
    expect(sessionCookie(response).settings).toContain("Secure");
  });
});

describe("getting back in (design.md 11.6)", () => {
  beforeAll(async () => {
    await ensureOwner();
  });

  it("reset-password prints a one-time link that sets a new password and signs out everywhere else", async () => {
    const email = "reset@example.com";
    await db.store.savePerson(email, "Grace Hopper");
    await db.arrange.setPasswordHash(email, (await db.store.findAccount(OWNER.email))!.passwordHash);
    const elsewhere = sessionCookie(await send(ownerApp, "POST", "/api/auth/sign-in", { email, password: PASSWORD }, { address: "192.0.2.60" })).token;

    const result = await resetPassword(db.store, SERVER, "Reset@Example.com");
    expect(result.ok).toBe(true);
    const link = /\/inbox\/reset\/([A-Za-z0-9_-]{43})/.exec(result.message);
    expect(link, result.message).not.toBeNull();
    const token = link![1]!;

    const seen = await send(ownerApp, "GET", `/api/auth/reset/${token}`);
    expect(await seen.json()).toEqual({ name: "Grace Hopper", email });
    await refused(await send(ownerApp, "POST", `/api/auth/reset/${token}`, { password: "too short" }), 400, "invalid");
    const used = await send(ownerApp, "POST", `/api/auth/reset/${token}`, { password: "a brand new password" });
    expect(used.status, await used.clone().text()).toBe(200);
    expect((await state(ownerApp, sessionCookie(used).token)).person?.email).toBe(email);

    await refused(await send(ownerApp, "GET", "/api/projects", undefined, { cookie: elsewhere }), 401, "signed_out");
    await refused(await send(ownerApp, "POST", "/api/auth/sign-in", { email, password: PASSWORD }, { address: "192.0.2.61" }), 401, "wrong_password");
    expect((await send(ownerApp, "POST", "/api/auth/sign-in", { email, password: "a brand new password" }, { address: "192.0.2.61" })).status).toBe(200);
    // Once only.
    await refused(await send(ownerApp, "POST", `/api/auth/reset/${token}`, { password: "another new password" }), 404, "link_used");
    await refused(await send(ownerApp, "GET", `/api/auth/reset/${token}`), 404, "link_used");
  });

  it("a link used twice at the same moment works once", async () => {
    const result = await resetPassword(db.store, SERVER, OWNER.email);
    const token = /\/inbox\/reset\/([A-Za-z0-9_-]{43})/.exec(result.message)![1]!;
    const answers = await Promise.all(
      ["first new password", "second new password"].map((password) => send(ownerApp, "POST", `/api/auth/reset/${token}`, { password })),
    );
    expect(answers.map((a) => a.status).sort()).toEqual([200, 404]);
    // Put the password back for the tests after.
    const again = await resetPassword(db.store, SERVER, OWNER.email);
    const back = /\/inbox\/reset\/([A-Za-z0-9_-]{43})/.exec(again.message)![1]!;
    expect((await send(ownerApp, "POST", `/api/auth/reset/${back}`, { password: PASSWORD })).status).toBe(200);
  });

  it("a link past its hour does nothing", async () => {
    const result = await resetPassword(db.store, SERVER, OWNER.email, Date.now() - 61 * 60_000);
    const token = /\/inbox\/reset\/([A-Za-z0-9_-]{43})/.exec(result.message)![1]!;
    await refused(await send(ownerApp, "POST", `/api/auth/reset/${token}`, { password: "a brand new password" }), 404, "link_used");
    expect((await send(ownerApp, "POST", "/api/auth/sign-in", { email: OWNER.email, password: PASSWORD }, { address: "192.0.2.62" })).status).toBe(200);
  });

  it("says plainly when nobody has the email", async () => {
    expect(await resetPassword(db.store, SERVER, "nobody@example.com")).toEqual({ ok: false, message: "Nobody on this server has the email nobody@example.com." });
    expect((await resetPassword(db.store, SERVER, "not an email")).ok).toBe(false);
  });

  it("make-owner makes an existing person an Owner, and only them", async () => {
    const email = "second@example.com";
    await db.store.savePerson(email, "Second");
    expect((await makeOwner(db.store, "nobody@example.com")).ok).toBe(false);
    const made = await makeOwner(db.store, email);
    expect(made).toEqual({ ok: true, message: "Second (second@example.com) is now an Owner: they hold every permission on every project." });
    expect((await db.store.findAccount(email))!.owner).toBe(true);
    expect((await makeOwner(db.store, email)).message).toContain("already an Owner");
  });
});

describe("the inbox's files (D-093)", () => {
  it("gives every screen's address the app's page, with a strict content policy", async () => {
    const app = teamApp();
    for (const address of ["/inbox", "/inbox/sign-in", "/inbox/reset/abc"]) {
      const response = await send(app, "GET", address);
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toContain("text/html");
      expect(response.headers.get("Content-Security-Policy")).toContain("script-src 'self'");
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    }
    expect((await send(app, "GET", "/")).headers.get("Location")).toBe("/inbox");
  });

  it("serves its fingerprinted files for good, and nothing outside its folder", async () => {
    const app = teamApp();
    const file = await send(app, "GET", "/inbox/assets/app-1a2b.js");
    expect(file.status).toBe(200);
    expect(file.headers.get("Cache-Control")).toContain("immutable");
    expect(await file.text()).toBe("console.log(1)");
    expect((await send(app, "GET", "/inbox/assets/missing.js")).status).toBe(404);
    expect((await send(app, "GET", "/inbox/assets/..%2F..%2Fpackage.json")).status).toBe(404);
    expect((await send(app, "GET", "/inbox/assets/.hidden.js")).status).toBe(404);
  });

  it("serves the theme script beside the page as a script, not kept for good (D-159)", async () => {
    const app = teamApp();
    const file = await send(app, "GET", "/inbox/theme.js");
    expect(file.status).toBe(200);
    expect(file.headers.get("Content-Type")).toContain("text/javascript");
    expect(file.headers.get("Cache-Control")).toBe("no-store");
    expect(await file.text()).toBe("/* theme */");
    const icon = await send(app, "GET", "/inbox/icon.svg");
    expect(icon.status).toBe(200);
    expect(icon.headers.get("Content-Type")).toBe("image/svg+xml");
    expect(await icon.text()).toBe("<svg/>");
    // Only the named files: any other name is a screen, and gets the page.
    const other = await send(app, "GET", "/inbox/other.js");
    expect(other.headers.get("Content-Type")).toContain("text/html");
  });
});
