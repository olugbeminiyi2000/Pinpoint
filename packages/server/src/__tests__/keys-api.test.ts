// Keys (design.md 11.4, 11.6, M3 step 4, D-105): made by a person for one project, shown once and
// kept only as a hash; an agent or CI sends one as `Authorization: Bearer`. A key works on its
// project's comments as "Ada's agent", never holds more than its person holds today, never manages
// anything, and stops when it is turned off, runs out, or its person leaves. Against a real
// database, in team mode.
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { KEY_MAX_DAYS, KEY_PATTERN, KEYS_PER_PERSON, apiErrorSchema, changesSchema, commentSchema, keyMadeSchema, keysSchema, pageOf, commentSummarySchema, type Comment } from "@pinpointjs/shared";
import { exampleNewComment } from "@pinpointjs/shared/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { routeRules } from "../access/guard";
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

// What an agent or CI sends: the key alone, no cookie.
function withKey(token: string, method: string, pathname: string, body?: unknown, extra: Record<string, string> = {}) {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, ...extra };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return app.request(pathname, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}

async function refusal(response: Response, status: number): Promise<string> {
  const text = await response.text();
  expect(response.status, text).toBe(status);
  return apiErrorSchema.parse(JSON.parse(text)).error.message;
}

async function makeKey(who: Someone, role = "Agent", project = "sample", ends: number | null = null) {
  const made = await send(who, "POST", `/api/projects/${project}/keys`, { name: `${role} key`, role, ends_in_days: ends });
  expect(made.status, await made.clone().text()).toBe(201);
  return keyMadeSchema.parse(await made.json());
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

// The clock always reads 1 ms past a whole second, so a store keeping times less exactly than the
// millisecond gives a different end date (SQL Server's older time type keeps 1/300 s, D-131).
beforeEach(() => {
  clock = Math.floor(Date.now() / 1000) * 1000 + 1;
});

afterAll(async () => {
  await db?.drop();
});

describe("making a key", () => {
  it("shows it once, keeps only its hash, and records who made it", async () => {
    const dana = await withRole("Dana Developer", "Developer");
    const { key, token } = await makeKey(dana);
    expect(token).toMatch(KEY_PATTERN);
    expect(key).toMatchObject({ name: "Agent key", role: "Agent", hint: token.slice(0, 8), yours: true, state: "working", last_used_at: null, ends_at: null });
    expect(await db.arrange.keyHash(key.id)).toBe(tokenHash(token));
    // The list never carries the key itself.
    const listed = await send(dana, "GET", "/api/projects/sample/keys");
    const text = await listed.text();
    expect(text).not.toContain(token);
    expect(keysSchema.parse(JSON.parse(text)).keys.map((k) => k.id)).toEqual([key.id]);
    const record = changesSchema.parse(await (await send(owner, "GET", "/api/projects/sample/changes?limit=5")).json());
    expect(record.items[0]).toMatchObject({ what: "key_made", by: { name: "Dana Developer" }, role: "Agent", note: "Agent key" });
  });

  it("offers only roles a key may have, and only within the maker's own", async () => {
    const rita = await withRole("Rita Reviewer", "Reviewer");
    const offered = keysSchema.parse(await (await send(rita, "GET", "/api/projects/sample/keys")).json());
    expect(offered.roles.map((r) => r.name)).not.toContain("Admin");
    expect(offered.roles.find((r) => r.name === "Agent")).toEqual({ name: "Agent", givable: false, suggested: true });
    expect(offered.roles.find((r) => r.name === "Reviewer")?.givable).toBe(true);
    expect(await refusal(await send(rita, "POST", "/api/projects/sample/keys", { name: "Mine", role: "Agent", ends_in_days: null }), 403)).toBe(
      "The Agent role can do things your role cannot, so a key of yours cannot have it.",
    );
    expect(await refusal(await send(owner, "POST", "/api/projects/sample/keys", { name: "Mine", role: "Admin", ends_in_days: null }), 403)).toBe(
      "A key never manages people, roles, keys or settings, so it cannot have the Admin role.",
    );
    await send(owner, "POST", "/api/projects/sample/roles", { name: "Tidy-up", permissions: ["view", "settings"] });
    expect(await refusal(await send(owner, "POST", "/api/projects/sample/keys", { name: "Mine", role: "Tidy-up", ends_in_days: null }), 403)).toBe(
      "A key never manages people, roles, keys or settings, so it cannot have the Tidy-up role.",
    );
  });

  it("gives an end date when asked, and refuses more than a person's share of working keys", async () => {
    const dev = await withRole("Many Keys", "Developer");
    const { key } = await makeKey(dev, "Agent", "sample", 30);
    expect(new Date(key.ends_at!).getTime()).toBe(clock + 30 * DAY_MS);
    for (let n = 1; n < KEYS_PER_PERSON; n++) await makeKey(dev);
    expect(await refusal(await send(dev, "POST", "/api/projects/sample/keys", { name: "One more", role: "Agent", ends_in_days: null }), 409)).toMatch(/Turn one off first/);
    expect((await send(dev, "DELETE", `/api/projects/sample/keys/${key.id}`)).status).toBe(204);
    await makeKey(dev);
  });

  it("counts keys made at the same moment against each other, so one past the share is never made", async () => {
    const dev = await withRole("Keys At Once", "Developer");
    for (let n = 1; n < KEYS_PER_PERSON; n++) await makeKey(dev);
    const answers = await Promise.all(Array.from({ length: 6 }, (_, i) => send(dev, "POST", "/api/projects/sample/keys", { name: `At once ${i}`, role: "Agent", ends_in_days: null })));
    expect(answers.map((a) => a.status).sort()).toEqual([201, 409, 409, 409, 409, 409]);
  });

  it("ends on any day from tomorrow to ten years on, never sooner or later", async () => {
    const dev = await withRole("Day Picker", "Developer");
    for (const days of [1, 12, KEY_MAX_DAYS]) {
      const { key } = await makeKey(dev, "Agent", "sample", days);
      expect(new Date(key.ends_at!).getTime()).toBe(clock + days * DAY_MS);
    }
    for (const days of [0, -3, 2.5, KEY_MAX_DAYS + 1]) {
      expect((await send(dev, "POST", "/api/projects/sample/keys", { name: "Odd day", role: "Agent", ends_in_days: days })).status).toBe(400);
    }
  });
});

describe("working with a key", () => {
  it("works on its project's comments as its person's agent", async () => {
    const dana = await withRole("Dana Lee", "Developer");
    const { token, key } = await makeKey(dana);
    const comment = await newComment(owner);
    const list = await withKey(token, "GET", "/api/projects/sample/comments?limit=5");
    expect(list.status).toBe(200);
    expect((await withKey(token, "POST", `/api/comments/${comment.number}/replies`, { text: "Looking." })).status).toBe(201);
    expect((await withKey(token, "POST", `/api/comments/${comment.number}/status`, { action: "claim" })).status).toBe(200);
    const after = await commentNow(comment.number);
    expect(after.claimed_by).toEqual({ name: "Dana's agent" });
    expect(after.thread.slice(-2).map((e) => [e.type, e.by?.name])).toEqual([
      ["reply", "Dana's agent"],
      ["claimed", "Dana's agent"],
    ]);
    // "Claimed by me" is its person's claims, which the person shares.
    const mine = pageOf(commentSummarySchema).parse(await (await withKey(token, "GET", "/api/projects/sample/comments?limit=5&mine=true")).json());
    expect(mine.items.map((c) => c.number)).toEqual([comment.number]);
    const theirs = pageOf(commentSummarySchema).parse(await (await send(dana, "GET", "/api/projects/sample/comments?limit=5&mine=true")).json());
    expect(theirs.items.map((c) => c.number)).toEqual([comment.number]);
    // Its person may let go of what their agent holds.
    expect((await send(dana, "POST", `/api/comments/${comment.number}/status`, { action: "unclaim" })).status).toBe(200);
    const listed = keysSchema.parse(await (await send(dana, "GET", "/api/projects/sample/keys")).json());
    expect(listed.keys.find((k) => k.id === key.id)?.last_used_at).not.toBeNull();
  });

  it("does not close comments with the Agent role: a person decides", async () => {
    const dana = await withRole("Dee Agentowner", "Developer");
    const { token } = await makeKey(dana);
    const question = await newComment(owner, "question");
    expect(await refusal(await withKey(token, "POST", `/api/comments/${question.number}/status`, { action: "answer", text: "Yes." }), 403)).toBe(
      `An agent may not answer ${question.number}: that closes the comment, so a person decides. Reply with your suggestion instead.`,
    );
  });

  it("never holds more than its person holds today: lowering the person lowers the key", async () => {
    const dev = await withRole("Lowered Lou", "Developer");
    const { token } = await makeKey(dev, "Full agent");
    const first = await newComment(owner);
    expect((await withKey(token, "POST", `/api/comments/${first.number}/status`, { action: "claim" })).status).toBe(200);
    await db.store.giveRole({ projectKey: "sample", personId: dev.person.id, roleName: "Reviewer", by: owner.person.id });
    const second = await newComment(owner);
    expect(await refusal(await withKey(token, "POST", `/api/comments/${second.number}/status`, { action: "claim" }), 403)).toBe("An agent may not claim comments or let go of them.");
    // What both still hold works.
    expect((await withKey(token, "GET", `/api/comments/${second.number}`)).status).toBe(200);
  });

  it("never manages anything and never acts as an Owner, whatever its person may do", async () => {
    const { token } = await makeKey(owner, "Full agent");
    const notForKeys = async (response: Response) => expect(await refusal(response, 403)).toBe("A key cannot do this: it is for a person signed in to the inbox.");
    await notForKeys(await withKey(token, "GET", "/api/projects"));
    await notForKeys(await withKey(token, "POST", "/api/projects", { name: "New", key: "new", allowed_origins: ["http://localhost:1"], shared_folders: [] }));
    await notForKeys(await withKey(token, "GET", "/api/projects/sample/keys"));
    await notForKeys(await withKey(token, "POST", "/api/projects/sample/keys", { name: "Another", role: "Agent", ends_in_days: null }));
    expect(await refusal(await withKey(token, "GET", "/api/projects/sample/people"), 403)).toBe("An agent may not see or change this project's people.");
    expect(await refusal(await withKey(token, "PUT", "/api/projects/sample/settings", { name: "Renamed", allowed_origins: ["http://localhost:1"], shared_folders: [] }), 403)).toBe(
      "An agent may not change this project's settings.",
    );

    // A role can be changed after a key has it: the key still never gains what manages.
    await send(owner, "POST", "/api/projects/sample/roles", { name: "Helper", permissions: ["view", "reply"] });
    const helper = await makeKey(owner, "Helper");
    const roles = await (await send(owner, "GET", "/api/projects/sample/roles")).json();
    const role = (roles as { roles: { id: string; name: string }[] }).roles.find((r) => r.name === "Helper")!;
    expect((await send(owner, "PUT", `/api/projects/sample/roles/${role.id}`, { name: "Helper", permissions: ["view", "reply", "settings", "people"] })).status).toBe(204);
    expect((await withKey(helper.token, "GET", "/api/projects/sample/settings")).status).toBe(403);
    expect((await withKey(helper.token, "GET", "/api/projects/sample/people")).status).toBe(403);
  });

  it("works on its own project only, without saying whether another exists", async () => {
    const { token } = await makeKey(owner, "Full agent");
    expect(await refusal(await withKey(token, "GET", "/api/projects/other/comments?limit=5"), 404)).toBe("Nothing here for this key: it works on the project sample only.");
    expect(await refusal(await withKey(token, "GET", "/api/projects/nowhere/comments?limit=5"), 404)).toBe("Nothing here for this key: it works on the project sample only.");
  });

  it("is refused by every route that is not about its project's comments", async () => {
    const { token } = await makeKey(owner, "Full agent");
    const asked: string[] = [];
    for (const [route, rule] of routeRules(app)) {
      const forPeople = "signedIn" in rule || "owner" in rule || ("project" in rule && rule.notByKey === true);
      if (!forPeople) continue;
      const [method, pathname] = route.split(" ") as [string, string];
      const response = await withKey(token, method, pathname.replace(/:(\w+)/g, "x"));
      expect(response.status, route).toBe(403);
      expect(apiErrorSchema.parse(await response.json()).error.code, route).toBe("not_for_keys");
      asked.push(route);
    }
    expect(asked).toEqual(expect.arrayContaining(["GET /api/projects", "POST /api/projects", "GET /api/projects/:key/keys", "DELETE /api/projects/:key/keys/:keyId", "GET /api/changes"]));
  });

  it("is not taken over by the local mode header in team mode", async () => {
    const rita = await withRole("Header Rita", "Reviewer");
    const comment = await newComment(owner);
    const response = await app.request(`/api/comments/${comment.number}/replies`, {
      method: "POST",
      headers: { Cookie: `${SESSION_COOKIE}=${rita.cookie}`, "Content-Type": "application/json", "X-Pinpoint-As": "agent" },
      body: JSON.stringify({ text: "Me, not an agent." }),
    });
    expect(response.status).toBe(201);
    expect((await commentNow(comment.number)).thread.at(-1)?.by).toEqual({ name: "Header Rita" });
  });
});

describe("a CI key (11.1, M3 step 7)", () => {
  it("uploads a build, which a Developer may not, and does nothing else", async () => {
    const piece = JSON.stringify({ file: "src/app/page.tsx", code: "9fz0c3m7", elements: [{ line: 9, col: 4, tag: "main", kind: "drawn", component: "Page" }], noRoot: [] });
    const fingerprint = crypto.createHash("sha256").update(piece).digest("hex");
    const commit = crypto.randomBytes(20).toString("hex");
    const list = { project: "sample", commit, changed: false, created_at: "2026-12-23T09:00:00.000Z", shared_folders: [], files: { "9fz0c3m7": { file: "src/app/page.tsx", piece: fingerprint } } };
    const { token } = await makeKey(await withRole("Ada Builds", "Admin"), "CI");
    const sent = await withKey(token, "POST", "/api/projects/sample/builds", list);
    expect(sent.status, await sent.clone().text()).toBe(200);
    const put = await app.request(`/api/projects/sample/pieces/${fingerprint}`, { method: "PUT", headers: { Authorization: `Bearer ${token}` }, body: piece });
    expect(put.status, await put.clone().text()).toBe(200);
    // A Developer, signed in or through a key, may not upload.
    const dana = await withRole("Dana Upload", "Developer");
    expect(await refusal(await send(dana, "POST", "/api/projects/sample/builds", list), 403)).toMatch(/report builds and deploys/);
    expect((await withKey((await makeKey(dana)).token, "POST", "/api/projects/sample/builds", list)).status).toBe(403);
    // And a CI key sees nothing of the project: to it, the comments are not there.
    expect((await withKey(token, "GET", "/api/projects/sample/comments?limit=5")).status).toBe(404);
    // It reports deploys too (12.3, M3 step 8), which a Developer may not.
    expect((await withKey(token, "GET", "/api/projects/sample/environments/demo")).status).toBe(200);
    const deployed = { commit, previous: null, commits: [], contains: [] };
    expect((await withKey(token, "POST", "/api/projects/sample/environments/demo/deploys", deployed)).status).toBe(200);
    expect(await refusal(await send(dana, "POST", "/api/projects/sample/environments/demo/deploys", deployed), 403)).toMatch(/report builds and deploys/);
    // An Owner need not be on the project: their keys hold the role's permissions there.
    expect(await db.store.memberAccess(owner.person.id, "sample")).toBeNull();
    const ownerCi = await makeKey(owner, "CI");
    expect((await withKey(ownerCi.token, "POST", "/api/projects/sample/builds", { ...list, commit: crypto.randomBytes(20).toString("hex") })).status).toBe(200);
    expect((await withKey(ownerCi.token, "GET", "/api/projects/sample/comments?limit=1")).status).toBe(404);
    expect((await withKey((await makeKey(owner, "Agent")).token, "GET", "/api/projects/sample/comments?limit=1")).status).toBe(200);
  });
});

describe("when a key stops working", () => {
  it("is refused with the reason, so whoever set it up knows what to do", async () => {
    const dev = await withRole("Stopped Sid", "Developer");
    const comments = "/api/projects/sample/comments?limit=1";
    expect(await refusal(await withKey("not-a-key", "GET", comments), 401)).toBe("This is not a Pinpoint key. A key starts with ppk_ and is shown once, when it is made.");
    expect(await refusal(await withKey(`ppk_${newToken()}`, "GET", comments), 401)).toMatch(/^This key is not one this server knows\./);

    const ending = await makeKey(dev, "Agent", "sample", 7);
    expect((await withKey(ending.token, "GET", comments)).status).toBe(200);
    clock += 7 * DAY_MS;
    expect(await refusal(await withKey(ending.token, "GET", comments), 401)).toMatch(/^This key ran out on /);
    clock = Date.now();
    const listed = keysSchema.parse(await (await send(dev, "GET", "/api/projects/sample/keys")).json());
    expect(listed.keys.find((k) => k.id === ending.key.id)?.state).toBe("working");

    const off = await makeKey(dev);
    expect((await send(dev, "DELETE", `/api/projects/sample/keys/${off.key.id}`)).status).toBe(204);
    expect(await refusal(await withKey(off.token, "GET", comments), 401)).toMatch(/^This key was turned off\./);
    expect(await refusal(await send(dev, "DELETE", `/api/projects/sample/keys/${off.key.id}`), 409)).toBe("This key is turned off already.");
  });

  it("no longer counts among its person's working keys once it has run out", async () => {
    const dev = await withRole("Run Out Rae", "Developer");
    clock = Date.now() - 2 * DAY_MS;
    await makeKey(dev, "Agent", "sample", 1); // ran out yesterday
    clock = Date.now();
    for (let n = 0; n < KEYS_PER_PERSON; n++) await makeKey(dev);
  });

  it("writes when it was last used at most once a minute", async () => {
    const dev = await withRole("Busy Bea", "Developer");
    const { token, key } = await makeKey(dev);
    const lastUsed = async () => keysSchema.parse(await (await send(dev, "GET", "/api/projects/sample/keys")).json()).keys.find((k) => k.id === key.id)!.last_used_at;
    const comments = "/api/projects/sample/comments?limit=1";
    await withKey(token, "GET", comments);
    const first = await lastUsed();
    expect(first).not.toBeNull();
    await withKey(token, "GET", comments);
    expect(await lastUsed()).toBe(first);
    await db.arrange.keyUsedAgo(key.id, 2);
    const aged = await lastUsed();
    await withKey(token, "GET", comments);
    expect(new Date((await lastUsed())!).getTime()).toBeGreaterThan(new Date(aged!).getTime());
  });

  it("stops when its person is taken off the project, and stays off if they come back", async () => {
    const leaver = await withRole("Leaving Lee", "Developer");
    const { token, key } = await makeKey(leaver);
    expect((await send(owner, "DELETE", `/api/projects/sample/people/${leaver.person.id}`)).status).toBe(204);
    expect(await refusal(await withKey(token, "GET", "/api/projects/sample/comments?limit=1"), 401)).toMatch(/^This key was turned off\./);
    await db.store.giveRole({ projectKey: "sample", personId: leaver.person.id, roleName: "Developer", by: owner.person.id });
    expect((await withKey(token, "GET", "/api/projects/sample/comments?limit=1")).status).toBe(401);
    const theirs = keysSchema.parse(await (await send(leaver, "GET", "/api/projects/sample/keys")).json());
    expect(theirs.keys.find((k) => k.id === key.id)?.state).toBe("turned_off");
  });

  // Removing a person and deleting a role both turn the key off or are refused first, so these are
  // reached only if a row goes another way; the key must still stop.
  it("stops when its person is no longer on the project, or its role is gone, however that came about", async () => {
    const left = await withRole("Quiet Quinn", "Developer");
    const away = await makeKey(left);
    await db.arrange.dropMembership(left.person.id);
    expect(await refusal(await withKey(away.token, "GET", "/api/projects/sample/comments?limit=1"), 401)).toBe("The person this key belongs to is no longer on sample, so the key no longer works.");

    const kept = await withRole("Roleless Rae", "Developer");
    const orphan = await makeKey(kept);
    await db.arrange.forgetKeyRole(orphan.key.id);
    expect(await refusal(await withKey(orphan.token, "GET", "/api/projects/sample/comments?limit=1"), 401)).toMatch(/^This key's role was deleted\./);
  });

  it("stops when its person is turned off", async () => {
    const gone = await withRole("Gone Gil", "Developer");
    const { token } = await makeKey(gone);
    await db.arrange.turnOffPerson(gone.person.id);
    expect(await refusal(await withKey(token, "GET", "/api/projects/sample/comments?limit=1"), 401)).toBe("The person this key belongs to can no longer sign in, so the key no longer works.");
  });
});

describe("seeing and turning off keys", () => {
  it("shows each person their own keys, and everyone's to those with `keys`, who may turn any off", async () => {
    const amy = await withRole("Amy Keys", "Developer");
    const bob = await withRole("Bob Keys", "Developer");
    const admin = await withRole("Ada Admin", "Admin");
    const amys = await makeKey(amy);
    const bobs = await makeKey(bob);
    const amySees = keysSchema.parse(await (await send(amy, "GET", "/api/projects/sample/keys")).json());
    expect(amySees.everyone).toBe(false);
    expect(amySees.keys.map((k) => k.id)).toEqual([amys.key.id]);
    // Someone else's key is not there for Amy.
    expect(await refusal(await send(amy, "DELETE", `/api/projects/sample/keys/${bobs.key.id}`), 404)).toBe("There is no key by that id on this project.");
    const adminSees = keysSchema.parse(await (await send(admin, "GET", "/api/projects/sample/keys")).json());
    expect(adminSees.everyone).toBe(true);
    expect(adminSees.keys.map((k) => k.id)).toEqual(expect.arrayContaining([amys.key.id, bobs.key.id]));
    expect(adminSees.keys.find((k) => k.id === bobs.key.id)).toMatchObject({ yours: false, person: { name: "Bob Keys" } });
    expect((await send(admin, "DELETE", `/api/projects/sample/keys/${bobs.key.id}`)).status).toBe(204);
    const record = changesSchema.parse(await (await send(owner, "GET", "/api/projects/sample/changes?limit=1")).json());
    expect(record.items[0]).toMatchObject({ what: "key_turned_off", by: { name: "Ada Admin" }, about: { name: "Bob Keys" }, note: "Agent key" });
  });

  it("has no keys on a local server, where the agent needs none", async () => {
    const nowhere = path.join(os.tmpdir(), "pinpoint-no-pictures");
    const local = makeApp({
      mode: "local",
      setupCode: new SetupCode(null),
      store: db.store,
      pictures: new DiskStorage(nowhere),
      secret: crypto.randomBytes(32),
      publicUrl: SERVER,
      widgetDir: nowhere,
      author: await db.store.savePerson("keyless@localhost", "Keyless reviewer"),
      agent: await db.store.savePerson("keyless-agent@localhost", "Keyless agent"),
    });
    const ask = (method: string, body?: unknown) =>
      local.request("/api/projects/sample/keys", { method, headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    expect(await refusal(await ask("GET"), 409)).toMatch(/^This server runs in local mode/);
    expect(await refusal(await ask("POST", { name: "Laptop", role: "Agent", ends_in_days: null }), 409)).toMatch(/^This server runs in local mode/);
  });

  it("keeps a role while a working key has it, and lets it go once the key is off", async () => {
    await send(owner, "POST", "/api/projects/sample/roles", { name: "Bot", permissions: ["view", "reply"] });
    const roles = await (await send(owner, "GET", "/api/projects/sample/roles")).json();
    const bot = (roles as { roles: { id: string; name: string; keys: number }[] }).roles.find((r) => r.name === "Bot")!;
    const { key } = await makeKey(owner, "Bot");
    expect(await refusal(await send(owner, "DELETE", `/api/projects/sample/roles/${bot.id}`), 409)).toBe("1 working key has the Bot role. To delete it, turn the key off first.");
    expect((await send(owner, "DELETE", `/api/projects/sample/keys/${key.id}`)).status).toBe(204);
    expect((await send(owner, "DELETE", `/api/projects/sample/roles/${bot.id}`)).status).toBe(204);
    // The turned-off key still says which role it had.
    const keys = keysSchema.parse(await (await send(owner, "GET", "/api/projects/sample/keys")).json());
    expect(keys.keys.find((k) => k.id === key.id)).toMatchObject({ role: "Bot", state: "turned_off" });
  });
});
