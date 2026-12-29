// Passing a comment on (design.md 13.1, D-108, D-155): it goes to someone who can see the project,
// with a note. The status and the claim stay; the thread says who passed it to whom; `passed_to`
// says who has it now. Refused when closed, past the project's limit, to oneself, to someone who
// cannot see the project, by a role without `pass_on`, and by an agent whatever its key holds.
// Against a real database, like every server test, in team mode.
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { apiErrorSchema, changesSchema, commentSchema, keyMadeSchema, pageOf, commentSummarySchema, rolesSchema, type Comment } from "@pinpointjs/shared";
import { passTargetsSchema } from "@pinpointjs/shared/inbox";
import { exampleNewComment } from "@pinpointjs/shared/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_ROLES } from "../access/permissions";
import { makeApp, type PinpointApp } from "../api/app";
import { SESSION_COOKIE } from "../auth/auth-routes";
import { SetupCode } from "../auth/setup-code";
import { newToken, tokenHash } from "../auth/tokens";
import { DiskStorage } from "../pictures/disk-storage";
import { seedProjects } from "../seed/seed-projects";
import type { PersonRecord } from "../store/store";
import { passTargetsOf } from "../store/pass-targets";
import { freshStore, type StoreUnderTest } from "./store-under-test";

let db: StoreUnderTest;
let app: PinpointApp;
let owner: Someone;
let dev: Someone;
let rita: Someone;
let dana: Someone;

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

function send(who: Someone | { token: string }, method: string, pathname: string, body?: unknown) {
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
  const made = await send(who, "POST", `/api/projects/${project}/comments`, exampleNewComment({ client_id: crypto.randomUUID(), kind: "bug" }));
  expect(made.status, await made.clone().text()).toBe(201);
  return commentSchema.parse(await made.json());
}

const pass = (who: Someone | { token: string }, number: string, to: string, note = "Can you look at this?") => send(who, "POST", `/api/comments/${number}/pass`, { to, note });

async function passed(who: Someone, number: string, to: string, note?: string): Promise<Comment> {
  const response = await pass(who, number, to, note);
  expect(response.status, await response.clone().text()).toBe(200);
  return commentSchema.parse(await response.json());
}

async function setPassesMost(key: string, most: number | null) {
  const project = (await db.store.findProject(key))!;
  await db.store.updateSettings(key, { name: project.name, allowedOrigins: project.allowedOrigins, sharedFolders: [], limits: { ...project.limits, passes_most: most } }, owner.person.id);
}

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
    publicUrl: "http://localhost:3475",
    widgetDir: nowhere,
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
  dana = await withRole("Dana Developer", "Developer");
});

afterAll(async () => {
  await db?.drop();
});

describe("passing a comment on", () => {
  it("sets who has it and adds a thread line with the note, leaving the status and the claim as they were", async () => {
    const c = await newComment(rita);
    expect((await send(dev, "POST", `/api/comments/${c.number}/status`, { action: "claim" })).status).toBe(200);
    const after = await passed(dev, c.number, dana.person.id, "Dana knows the cart code.");
    expect(after.passed_to).toEqual({ name: "Dana Developer" });
    expect(after).toMatchObject({ status: "in_progress", claimed_by: { name: "Dele Developer" } });
    const line = after.thread.at(-1)!;
    expect(line).toMatchObject({ type: "passed", by: { name: "Dele Developer" }, to: { name: "Dana Developer" }, text: "Dana knows the cart code." });
    // Every other kind of line says no one it went to.
    expect(after.thread.slice(0, -1).every((e) => e.to === null)).toBe(true);
    // Passed on again, the newest one has it.
    const again = await passed(dana, c.number, rita.person.id);
    expect(again.passed_to).toEqual({ name: "Rita Reviewer" });
    expect(again.thread.filter((e) => e.type === "passed").map((e) => e.to?.name)).toEqual(["Dana Developer", "Rita Reviewer"]);
  });

  it("finds the note in a search", async () => {
    const c = await newComment(owner);
    await passed(owner, c.number, dev.person.id, "zebracrossing wording");
    const found = pageOf(commentSummarySchema).parse(await (await send(owner, "GET", `/api/projects/sample/comments?q=${encodeURIComponent("zebracrossing")}`)).json());
    expect(found.items.map((i) => i.number)).toEqual([c.number]);
  });

  it("is refused once the comment is closed, saying why and what to do", async () => {
    const c = await newComment(owner);
    expect((await send(owner, "POST", `/api/comments/${c.number}/status`, { action: "wont_do", text: "Not now." })).status).toBe(200);
    expect(await refusal(await pass(owner, c.number, dev.person.id), 409)).toBe(`${c.number} is marked won't do, so it cannot be passed on. Reopen it first.`);
    expect((await send(owner, "POST", `/api/comments/${c.number}/status`, { action: "reopen", text: "We should do it after all." })).status).toBe(200);
    await passed(owner, c.number, dev.person.id);
  });

  it("is refused when the comment is accepted", async () => {
    const c = await newComment(owner);
    const steps: [string, unknown][] = [
      ["status", { action: "claim" }],
      ["fix", { commit: "0123456789abcdef0123456789abcdef01234567", note: "Moved the button." }],
      ["status", { action: "accept" }],
    ];
    for (const [where, body] of steps) {
      const r = await send(owner, "POST", `/api/comments/${c.number}/${where}`, body);
      expect(r.status, await r.clone().text()).toBe(200);
    }
    expect(await refusal(await pass(owner, c.number, dev.person.id), 409)).toBe(`${c.number} is accepted, so it cannot be passed on. Reopen it first.`);
  });

  it("stops at the project's limit and goes on when the limit is raised or taken off", async () => {
    await setPassesMost("sample", 2);
    try {
      const c = await newComment(owner);
      await passed(owner, c.number, dev.person.id);
      await passed(dev, c.number, dana.person.id);
      expect(await refusal(await pass(dana, c.number, rita.person.id), 409)).toBe(`${c.number} has been passed on 2 times, the most SAMPLE allows. Claim it or reply instead.`);
      expect((await send(owner, "GET", `/api/comments/${c.number}`)).status).toBe(200);
      expect(commentSchema.parse(await (await send(owner, "GET", `/api/comments/${c.number}`)).json()).passed_to).toEqual({ name: "Dana Developer" });
      await setPassesMost("sample", null);
      await passed(dana, c.number, rita.person.id);
    } finally {
      await setPassesMost("sample", null);
    }
  });

  it("is refused to oneself and to someone who cannot see the project", async () => {
    const c = await newComment(owner);
    expect(await refusal(await pass(dev, c.number, dev.person.id), 400)).toBe(`${c.number} was not passed on: you cannot pass a comment to yourself.`);
    const elsewhere = await withRole("Efe Elsewhere", "Developer", "other");
    expect(await refusal(await pass(dev, c.number, elsewhere.person.id), 400)).toBe(`${c.number} was not passed on: that person cannot see SAMPLE.`);
    expect(await refusal(await pass(dev, c.number, crypto.randomUUID()), 400)).toBe(`${c.number} was not passed on: that person cannot see SAMPLE.`);
    expect(await refusal(await send(dev, "POST", `/api/comments/${c.number}/pass`, { to: "dana", note: "x" }), 400)).toMatch(new RegExp(`^${c.number} was not passed on\\. .*choose who it goes to`));
    expect(await refusal(await send(dev, "POST", `/api/comments/${c.number}/pass`, { to: dana.person.id, note: "" }), 400)).toMatch(/a note for them/);
    // Nothing was passed by any of these.
    expect(commentSchema.parse(await (await send(owner, "GET", `/api/comments/${c.number}`)).json()).passed_to).toBeNull();
  });

  it("needs `pass_on`: a role without it is refused, and so is an agent whatever its key's role holds", async () => {
    const c = await newComment(owner);
    const viewer = await someone("Vee Viewer");
    const made = await send(owner, "POST", "/api/projects/sample/roles", { name: "Viewer", permissions: ["view", "reply"] });
    expect(made.status, await made.clone().text()).toBe(201);
    expect(await db.store.giveRole({ projectKey: "sample", personId: viewer.person.id, roleName: "Viewer", by: owner.person.id })).toBe("given");
    expect(await refusal(await pass(viewer, c.number, dev.person.id), 403)).toBe("Your role on this project does not let you pass comments on to someone else. Ask one of its admins if you need to.");
    expect(await refusal(await send(viewer, "GET", "/api/projects/sample/pass-to"), 403)).toMatch(/pass comments on/);
    // A key whose role holds `pass_on` still may not: an agent never passes a comment on.
    const passer = await send(owner, "POST", "/api/projects/sample/roles", { name: "Passer", permissions: ["view", "pass_on"] });
    expect(passer.status, await passer.clone().text()).toBe(201);
    const key = await send(owner, "POST", "/api/projects/sample/keys", { name: "Passer key", role: "Passer", ends_in_days: null });
    expect(key.status, await key.clone().text()).toBe(201);
    const { token } = keyMadeSchema.parse(await key.json());
    expect(await refusal(await pass({ token }, c.number, dev.person.id), 403)).toBe(`An agent may not pass ${c.number} on: a person decides who works on what. Reply with your suggestion instead.`);
  });
});

describe("who a comment may be passed to", () => {
  it("lists the project's people who can see it and the Owners, by name, without the one asking", async () => {
    const names = passTargetsSchema.parse(await (await send(dev, "GET", "/api/projects/sample/pass-to")).json()).items.map((t) => t.name);
    expect(names).toContain("Olu Owner");
    expect(names).toContain("Dana Developer");
    expect(names).toContain("Rita Reviewer");
    expect(names).not.toContain("Dele Developer");
    expect(names).not.toContain("Efe Elsewhere");
    expect([...names]).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    const own = passTargetsSchema.parse(await (await send(owner, "GET", "/api/projects/sample/pass-to")).json()).items.map((t) => t.name);
    expect(own).not.toContain("Olu Owner");
    expect(own).toContain("Dele Developer");
  });

  it("leaves out someone turned off, and refuses a pass to them", async () => {
    const gone = await withRole("Gbenga Gone", "Developer");
    const c = await newComment(owner);
    const before = passTargetsSchema.parse(await (await send(owner, "GET", "/api/projects/sample/pass-to")).json()).items.map((t) => t.name);
    expect(before).toContain("Gbenga Gone");
    await db.arrange.turnOffPerson(gone.person.id);
    const after = passTargetsSchema.parse(await (await send(owner, "GET", "/api/projects/sample/pass-to")).json()).items.map((t) => t.name);
    expect(after).not.toContain("Gbenga Gone");
    expect(await refusal(await pass(owner, c.number, gone.person.id), 400)).toBe(`${c.number} was not passed on: that person cannot see SAMPLE.`);
  });

  it("leaves out a role that cannot see the project, and counts an Owner who is also a member once", () => {
    const got = passTargetsOf(
      [
        { id: "b", name: "Bola", permissions: ["view"] },
        { id: "c", name: "CI bot", permissions: ["report"] },
        { id: "o", name: "Olu", permissions: ["view"] },
      ],
      [{ id: "o", name: "Olu" }],
    );
    expect(got).toEqual([
      { id: "b", name: "Bola" },
      { id: "o", name: "Olu" },
    ]);
  });
});

describe("the roles every project starts with", () => {
  it("give `pass_on` to Admin, Developer and Reviewer, and not to the roles for keys", () => {
    const holding = DEFAULT_ROLES.filter((r) => r.permissions.includes("pass_on")).map((r) => r.key);
    expect(holding).toEqual(["admin", "developer", "reviewer"]);
  });

  it("are saved that way for a new project", async () => {
    const roles = rolesSchema.parse(await (await send(owner, "GET", "/api/projects/other/roles")).json());
    const holding = roles.roles.filter((r) => r.permissions.includes("pass_on")).map((r) => r.name);
    expect(holding.sort()).toEqual(["Admin", "Developer", "Reviewer"]);
  });
});

describe("the project's limit", () => {
  it("is set in the settings, checked, and written in the record of changes", async () => {
    const project = (await db.store.findProject("sample"))!;
    const base = { name: project.name, allowed_origins: project.allowedOrigins, shared_folders: [] };
    try {
      const bad = await send(owner, "PUT", "/api/projects/sample/settings", { ...base, limits: { ...project.limits, passes_most: 0 } });
      expect(bad.status).toBe(400);
      const good = await send(owner, "PUT", "/api/projects/sample/settings", { ...base, limits: { ...project.limits, passes_most: 3 } });
      expect(good.status, await good.clone().text()).toBe(200);
      expect((await db.store.findProject("sample"))!.limits.passes_most).toBe(3);
      const changes = changesSchema.parse(await (await send(owner, "GET", "/api/projects/sample/changes")).json());
      expect(JSON.stringify(changes.items[0])).toMatch(/most passes/);
    } finally {
      await setPassesMost("sample", null);
    }
  });
});

// A reopened comment stays with whoever worked on it last (D-166): the list names them, it counts
// as theirs, and anyone else who claims it takes it over from them, which the thread says.
describe("a reopened comment", () => {
  const status = (who: Someone, number: string, body: unknown) => send(who, "POST", `/api/comments/${number}/status`, body);
  const listed = async (who: Someone, number: string, query = "") =>
    pageOf(commentSummarySchema).parse(await (await send(who, "GET", `/api/projects/sample/comments?limit=100${query}`)).json()).items.find((c) => c.number === number);
  const read = async (number: string) => commentSchema.parse(await (await send(owner, "GET", `/api/comments/${number}`)).json());

  async function reopenedAfterDele(): Promise<Comment> {
    const c = await newComment(rita);
    expect((await status(dev, c.number, { action: "claim" })).status).toBe(200);
    expect((await send(dev, "POST", `/api/comments/${c.number}/fix`, { note: "Moved the button." })).status).toBe(200);
    expect((await status(owner, c.number, { action: "reopen", text: "Still overlaps on a phone." })).status).toBe(200);
    return c;
  }

  it("is listed for whoever worked on it last, and counts as theirs", async () => {
    const c = await reopenedAfterDele();
    expect(await listed(owner, c.number)).toMatchObject({ status: "reopened", claimed_by: { name: "Dele Developer" }, claimed_at: null });
    expect(await listed(dev, c.number, "&mine=true")).toBeDefined();
    expect(await listed(dana, c.number, "&mine=true")).toBeUndefined();
  });

  it("is taken over by someone else who claims it, and the thread names who it was taken from", async () => {
    const c = await reopenedAfterDele();
    expect((await status(dana, c.number, { action: "claim" })).status).toBe(200);
    const after = await read(c.number);
    expect(after).toMatchObject({ status: "in_progress", claimed_by: { name: "Dana Developer" } });
    expect(after.thread.at(-1)).toMatchObject({ type: "claimed", by: { name: "Dana Developer" }, to: { name: "Dele Developer" } });
    expect(await listed(owner, c.number)).toMatchObject({ claimed_by: { name: "Dana Developer" } });
  });

  it("names no one when whoever worked on it last claims it again, or when nobody had it", async () => {
    const c = await reopenedAfterDele();
    expect((await status(dev, c.number, { action: "claim" })).status).toBe(200);
    expect((await read(c.number)).thread.at(-1)).toMatchObject({ type: "claimed", by: { name: "Dele Developer" }, to: null });
    const fresh = await newComment(rita);
    expect((await status(dana, fresh.number, { action: "claim" })).status).toBe(200);
    expect((await read(fresh.number)).thread.at(-1)).toMatchObject({ type: "claimed", to: null });
  });

  it("is taken over by a commit from someone else that fixes it", async () => {
    const c = await reopenedAfterDele();
    const commit = crypto.randomBytes(20).toString("hex");
    const sent = await send(dana, "POST", "/api/projects/sample/commits", { commits: [{ commit, message: `Fixes ${c.number}` }] });
    expect(sent.status, await sent.clone().text()).toBe(200);
    const after = await read(c.number);
    expect(after).toMatchObject({ status: "fixed", claimed_by: { name: "Dana Developer" }, fix_commit: commit });
    expect(after.thread.find((e) => e.type === "claimed" && e.by?.name === "Dana Developer")).toMatchObject({ to: { name: "Dele Developer" } });
  });
});

// Tagging as a comment is made (D-169): who it is for is passed on to as it is made, and each person
// named with @ gets a "tagged" line; both count as theirs among the pins. Only people who can see the
// project, never the sender, and only by a role that may pass comments on; an old widget sends neither.
describe("tagging as a comment is made", () => {
  const make = (who: Someone, more: Record<string, unknown>) =>
    send(who, "POST", "/api/projects/sample/comments", { ...exampleNewComment({ client_id: crypto.randomUUID(), kind: "change" }), ...more });
  const pinsOf = async (who: Someone, number: string) => {
    const body = (await (await send(who, "GET", "/api/projects/sample/pins?env=local&page=%2F")).json()) as { items: { number: string; mine: Record<string, boolean> }[] };
    return body.items.find((p) => p.number === number);
  };

  it("passes it on to whoever it is for and tags each person named, each a thread line, and counts it as theirs", async () => {
    const made = await make(rita, { for_person: dana.person.id, tagged: [dev.person.id, dev.person.id] });
    expect(made.status, await made.clone().text()).toBe(201);
    const c = commentSchema.parse(await made.json());
    expect(c.passed_to).toEqual({ name: "Dana Developer" });
    expect(c.thread.map((e) => [e.type, e.by?.name, e.to?.name ?? null, e.text])).toEqual([
      ["created", "Rita Reviewer", null, null],
      ["passed", "Rita Reviewer", "Dana Developer", null],
      ["tagged", "Rita Reviewer", "Dele Developer", null],
    ]);
    expect((await pinsOf(dana, c.number))?.mine).toMatchObject({ passed: true, tagged: false });
    expect((await pinsOf(dev, c.number))?.mine).toMatchObject({ passed: false, tagged: true });
    expect((await pinsOf(owner, c.number))?.mine).toMatchObject({ made: false, passed: false, tagged: false });
  });

  it("makes a comment with neither as before, and a retry does not tag twice", async () => {
    const plain = await make(rita, {});
    expect(plain.status).toBe(201);
    expect(commentSchema.parse(await plain.json()).thread.map((e) => e.type)).toEqual(["created"]);
    const body = { ...exampleNewComment({ client_id: crypto.randomUUID(), kind: "change" }), tagged: [dana.person.id] };
    expect((await send(rita, "POST", "/api/projects/sample/comments", body)).status).toBe(201);
    const again = await send(rita, "POST", "/api/projects/sample/comments", body);
    expect(again.status).toBe(200);
    expect(commentSchema.parse(await again.json()).thread.filter((e) => e.type === "tagged")).toHaveLength(1);
  });

  it("refuses tagging oneself, someone who cannot see the project, and a role without `pass_on`", async () => {
    expect(await refusal(await make(rita, { for_person: rita.person.id }), 400)).toBe("The comment was not saved: you cannot tag yourself or make a comment for yourself.");
    expect(await refusal(await make(rita, { tagged: [rita.person.id] }), 400)).toBe("The comment was not saved: you cannot tag yourself or make a comment for yourself.");
    const elsewhere = await withRole("Oti Elsewhere", "Developer", "other");
    expect(await refusal(await make(rita, { tagged: [elsewhere.person.id] }), 400)).toBe("The comment was not saved: someone it tags cannot see SAMPLE.");
    const writer = await someone("Wale Writer");
    const role = await send(owner, "POST", "/api/projects/sample/roles", { name: "Writer", permissions: ["view", "comment"] });
    expect(role.status, await role.clone().text()).toBe(201);
    expect(await db.store.giveRole({ projectKey: "sample", personId: writer.person.id, roleName: "Writer", by: owner.person.id })).toBe("given");
    expect(await refusal(await make(writer, { tagged: [dana.person.id] }), 403)).toBe("The comment was not saved: your role cannot tag people or say who a comment is for. Send it without them.");
    expect((await make(writer, {})).status).toBe(201);
  });
});


describe("For you: what waits on a person (D-175)", () => {
  const ok = async (response: Response) => {
    expect(response.status, await response.clone().text()).toBeLessThan(300);
    return response;
  };
  const status = async (who: Someone, number: string, body: unknown) => ok(await send(who, "POST", `/api/comments/${number}/status`, body));
  const listFor = async (who: Someone) =>
    pageOf(commentSummarySchema).parse(await (await ok(await send(who, "GET", "/api/projects/sample/comments?for_me=true&limit=100"))).json()).items.map((c) => c.number).sort();
  const countsFor = async (who: Someone, query = "") => (await (await ok(await send(who, "GET", `/api/projects/sample/comments/counts${query}`))).json()) as { total: number; for_me: number };

  it("lists what was passed on to them, tags them, was reopened for them, or is theirs to check; nothing else", async () => {
    const fola = await withRole("Fola Developer", "Developer");
    const passedOn = await passed(rita, (await newComment(rita)).number, fola.person.id);
    const tagging = commentSchema.parse(await (await ok(await send(rita, "POST", "/api/projects/sample/comments", { ...exampleNewComment({ client_id: crypto.randomUUID(), kind: "change" }), tagged: [fola.person.id] }))).json());
    // Fola worked on it and fixed it; Rita reopened it: it is Fola's again.
    const reopened = await newComment(rita);
    await status(fola, reopened.number, { action: "claim" });
    await ok(await send(fola, "POST", `/api/comments/${reopened.number}/fix`, { note: "Done." }));
    await status(rita, reopened.number, { action: "reopen", text: "Still wrong." });
    // Fola made it; Dele fixed it: for Fola to check.
    const toCheck = await newComment(fola);
    await status(dev, toCheck.number, { action: "claim" });
    await ok(await send(dev, "POST", `/api/comments/${toCheck.number}/fix`, { note: "Done." }));
    // Not for Fola: passed on but closed, being worked on by Fola, made by Fola and still open, passed to someone else.
    const closed = await passed(rita, (await newComment(rita)).number, fola.person.id);
    await status(owner, closed.number, { action: "wont_do", text: "Not now." });
    const working = await newComment(rita);
    await status(fola, working.number, { action: "claim" });
    await newComment(fola);
    const forDana = await passed(rita, (await newComment(rita)).number, dana.person.id);

    expect(await listFor(fola)).toEqual([passedOn.number, tagging.number, reopened.number, toCheck.number].sort());
    expect(await listFor(dana)).toContain(forDana.number);
    expect(await listFor(dana)).not.toContain(passedOn.number);
    // The count is what picking For you gives, beside every other filter.
    expect((await countsFor(fola)).for_me).toBe(4);
    expect(await countsFor(fola, "?for_me=true")).toMatchObject({ total: 4, for_me: 4 });
    expect((await countsFor(fola, "?status=reopened")).for_me).toBe(1);
    // The home's card for the project says the same.
    const cards = (await (await ok(await send(fola, "GET", "/api/projects"))).json()) as { items: { key: string; for_me: number }[] };
    expect(cards.items.find((p) => p.key === "sample")?.for_me).toBe(4);
    // Once done, it no longer waits on them.
    await status(fola, toCheck.number, { action: "accept" });
    expect((await countsFor(fola)).for_me).toBe(3);
  });
});

describe("someone else's work in progress (D-177)", () => {
  const act = (who: Someone, number: string, body: unknown) => send(who, "POST", `/api/comments/${number}/status`, body);
  const fix = (who: Someone, number: string) => send(who, "POST", `/api/comments/${number}/fix`, { note: "Done." });

  it("is moved on only by whoever works on it, whoever it was passed on to, or an Owner or Admin", async () => {
    const question = commentSchema.parse(await (await send(rita, "POST", "/api/projects/sample/comments", exampleNewComment({ client_id: crypto.randomUUID(), kind: "question" }))).json());
    expect((await act(dev, question.number, { action: "claim" })).status).toBe(200);
    // Dana can fix, answer, mark won't do and pass on, but not Dele's work.
    const others = (doing: string) => `Someone else is working on ${question.number}. Only they, someone it was passed on to, or an Owner or Admin can ${doing}.`;
    expect(await refusal(await fix(dana, question.number), 403)).toBe(others("mark it fixed"));
    expect(await refusal(await act(dana, question.number, { action: "answer", text: "Yes." }), 403)).toBe(others("answer it"));
    expect(await refusal(await act(dana, question.number, { action: "wont_do", text: "No." }), 403)).toBe(others("mark it won't do"));
    expect(await refusal(await pass(dana, question.number, rita.person.id), 403)).toBe(others("pass it on"));
    expect(await refusal(await pass(rita, question.number, dana.person.id), 403)).toBe(others("pass it on"));
    // Replying is talking, never taking over: anyone may.
    expect((await send(dana, "POST", `/api/comments/${question.number}/replies`, { text: "I can help." })).status).toBe(201);
    // Dele passes it on to Dana: now she may move it on.
    await passed(dev, question.number, dana.person.id);
    // The list says so too, so the inbox's board offers her the moves.
    const listed = pageOf(commentSummarySchema).parse(await (await send(dana, "GET", "/api/projects/sample/comments?limit=100")).json()).items.find((c) => c.number === question.number);
    expect(listed?.passed_to).toEqual({ name: "Dana Developer" });
    expect((await fix(dana, question.number)).status).toBe(200);
    // An Owner may move on anyone's work.
    const other = await newComment(rita);
    expect((await act(dev, other.number, { action: "claim" })).status).toBe(200);
    expect((await pass(owner, other.number, dana.person.id)).status).toBe(200);
    const third = await newComment(rita);
    expect((await act(dev, third.number, { action: "claim" })).status).toBe(200);
    expect((await act(owner, third.number, { action: "wont_do", text: "Not now." })).status).toBe(200);
    // An open comment is anyone's.
    const open = await newComment(rita);
    expect((await act(dana, open.number, { action: "wont_do", text: "Not needed." })).status).toBe(200);
  });
});
