// Roles and permissions (design.md 11.6, M3 step 2, D-102): every route says what it needs, a
// person's role on a project decides what they may do there, an Owner holds everything, a changed
// role counts on the next request, and every change to who may do what is recorded. Against a real
// database, like every server test, in team mode.
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { apiErrorSchema, changesSchema, commentSchema, commitLinksSchema, projectAccessSchema, projectCardsSchema, type Comment } from "@pinpointjs/shared";
import { exampleNewComment } from "@pinpointjs/shared/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { routeRules } from "../access/guard";
import { DEFAULT_ROLES } from "../access/permissions";
import { makeApp, type PinpointApp } from "../api/app";
import { SESSION_COOKIE } from "../auth/auth-routes";
import { SetupCode } from "../auth/setup-code";
import { newToken, tokenHash } from "../auth/tokens";
import { makeOwner, resetPassword } from "../commands/people-commands";
import { DiskStorage } from "../pictures/disk-storage";
import { seedProjects } from "../seed/seed-projects";
import type { PersonRecord } from "../store/store";
import { freshStore, type StoreUnderTest } from "./store-under-test";

const SERVER = "http://localhost:3475";
const COMMIT = "0123456789abcdef0123456789abcdef01234567";

let db: StoreUnderTest;
let app: PinpointApp;
let owner: Someone;
let comment: Comment;
let pictureId: string;

type Someone = { person: PersonRecord; cookie: string };

// A person with a browser signed in: the session is made straight in the store.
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
  return status === 404 && !text.startsWith("{") ? text : apiErrorSchema.parse(JSON.parse(text)).error.message;
}

async function newComment(who: Someone, project = "sample"): Promise<Comment> {
  const made = await send(who, "POST", `/api/projects/${project}/comments`, exampleNewComment({ client_id: crypto.randomUUID(), kind: "question" }));
  expect(made.status, await made.clone().text()).toBe(201);
  return commentSchema.parse(await made.json());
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
    publicUrl: SERVER,
    widgetDir: nowhere,
    author: local,
    agent,
  });
  const made = await db.store.createFirstOwner({ email: "owner@example.com", name: "Olu Owner", passwordHash: "hash" });
  if (!("person" in made)) throw new Error("no owner");
  const cookie = newToken();
  await db.store.createSession(made.person.id, tokenHash(cookie), new Date(Date.now() + 86_400_000));
  owner = { person: made.person, cookie };
  comment = await newComment(owner);
  const ref = await db.store.findCommentRef(comment.number);
  pictureId = crypto.randomUUID();
  await db.store.addPicture({ id: pictureId, commentId: ref!.id, kind: "close_up", storageKey: "sample/1/x.webp", width: 10, height: 10, bytes: 10, mixed: false });
});

afterAll(async () => {
  await db?.drop();
});

describe("every route says what it needs", () => {
  it("has a rule for each route the app answers", () => {
    const rules = routeRules(app);
    const routes = app.routes.filter((r) => r.method !== "ALL");
    expect(routes.length).toBeGreaterThan(20);
    for (const r of routes) expect(rules.has(`${r.method} ${r.path}`), `${r.method} ${r.path} has no rule`).toBe(true);
    // Handlers for every method are only the middleware every request passes through.
    const everyMethod = [...new Set(app.routes.filter((r) => r.method === "ALL").map((r) => r.path))].sort();
    expect(everyMethod).toEqual(["/*", "/api/*", "/api/auth/*", "/saved/*"]);
  });

  // An example request for each route about a project, by the route's path.
  const example = (pathname: string): string =>
    pathname.replace(/:(\w+)/g, (_, name: string) => {
      const value = { key: "sample", project: "sample", number: comment.number, id: pictureId, personId: crypto.randomUUID(), roleId: crypto.randomUUID(), keyId: crypto.randomUUID(), fingerprint: "a".repeat(64), env: "demo" }[name];
      if (value === undefined) throw new Error(`No example value for :${name} in ${pathname}: add one here.`);
      return value;
    });
  const BODIES: Record<string, unknown> = {
    "POST /api/projects/:key/comments": () => exampleNewComment({ client_id: crypto.randomUUID() }),
    "POST /api/comments/:number/replies": { text: "Hello." },
    "POST /api/comments/:number/status": { action: "claim" },
    "POST /api/comments/:number/fix": { commit: COMMIT, note: "Done." },
    "POST /api/projects/:key/commits": { commits: [{ commit: COMMIT, message: "Fixes SAMPLE-1" }] },
    "POST /api/projects/:key/builds": { project: "sample", commit: COMMIT, changed: false, created_at: "2026-12-23T09:00:00.000Z", shared_folders: [], files: {} },
    "PUT /api/projects/:key/pieces/:fingerprint": { file: "src/a.tsx", code: "aaaaaaaa", elements: [], noRoot: [] },
    "POST /api/projects/:key/environments/:env/deploys": { commit: COMMIT, previous: null, commits: [], contains: [] },
    "POST /api/uploads": () => ({ comment: comment.number, kind: "screen", width: 10, height: 10, bytes: 10, mixed: false, content_type: "image/webp" }),
    "POST /api/projects/:key/invites": { role: "Developer" },
    "PUT /api/projects/:key/people/:personId": { role: "Developer" },
    "POST /api/projects/:key/roles": { name: "Designer", permissions: ["view"] },
    "PUT /api/projects/:key/roles/:roleId": { name: "Designer", permissions: ["view"] },
    "PUT /api/projects/:key/settings": { name: "Changed", allowed_origins: ["http://localhost:1"], shared_folders: [] },
    "POST /api/projects/:key/keys": { name: "Laptop agent", role: "Agent", ends_in_days: null },
    "POST /api/widget-token": { project: "sample", origin: "http://localhost:3461" },
  };

  it("answers someone with no role on a project as if the project were not there, on every route about one", async () => {
    const stranger = await someone("Sam Stranger");
    const asked: string[] = [];
    for (const [key, rule] of routeRules(app)) {
      if (!("project" in rule)) continue;
      const [method, pathname] = key.split(" ") as [string, string];
      const body = BODIES[key];
      const response = await send(stranger, method, example(pathname), typeof body === "function" ? body() : body);
      expect(response.status, `${key}: ${await response.clone().text()}`).toBe(404);
      asked.push(key);
    }
    expect(asked).toContain("GET /api/comments/:number");
    expect(asked).toContain("GET /saved/:project/:number");
    expect(asked).toContain("GET /api/files/:id");
    // The same people see it once they are on the project.
    await db.store.giveRole({ projectKey: "sample", personId: stranger.person.id, roleName: "Developer", by: owner.person.id });
    expect((await send(stranger, "GET", `/api/comments/${comment.number}`)).status).toBe(200);
    expect((await send(stranger, "GET", `/saved/sample/${comment.number}`)).status).toBe(200);
    expect((await send(stranger, "GET", `/api/files/${pictureId}`)).status).toBe(200);
  });
});

describe("a commit saying it fixes a comment (12.4, D-113)", () => {
  it("links the fix only for a role that may claim and fix; anyone else's commit only mentions it, saying why", async () => {
    const made = commentSchema.parse(await (await send(owner, "POST", "/api/projects/sample/comments", exampleNewComment({ client_id: crypto.randomUUID() }))).json());
    const rita = await withRole("Rita Rev", "Reviewer");
    const report = (who: typeof rita, commit: string) => send(who, "POST", "/api/projects/sample/commits", { commits: [{ commit, message: `Totals\n\nFixes ${made.number}` }] });
    const ritas = commitLinksSchema.parse(await (await report(rita, "1".repeat(40))).json());
    expect(ritas.links).toEqual([
      { commit: "1".repeat(40), number: made.number, outcome: "mentioned", words: `${made.number}: mentioned in 1111111. The commit says it fixes this, but its sender may not mark comments fixed.` },
    ]);
    const dev = await withRole("Dee Dev", "Developer");
    const devs = commitLinksSchema.parse(await (await report(dev, "2".repeat(40))).json());
    expect(devs.links[0]!.outcome).toBe("fixed");
    const after = commentSchema.parse(await (await send(owner, "GET", `/api/comments/${made.number}`)).json());
    expect([after.status, after.claimed_by?.name, after.fix_commit]).toEqual(["fixed", "Dee Dev", "2".repeat(40)]);
    expect(after.thread.map((e) => [e.type, e.by?.name])).toEqual([["created", "Olu Owner"], ["cleared", "Olu Owner"], ["commit_mentioned", "Rita Rev"], ["claimed", "Dee Dev"], ["fix_linked", "Dee Dev"]]);
  });
});

describe("a person's role on a project", () => {
  it("lists only the projects they may see, with their role on each; an Owner sees every one", async () => {
    const rita = await withRole("Rita Reviewer", "Reviewer");
    const cards = projectCardsSchema.parse(await (await send(rita, "GET", "/api/projects")).json());
    expect(cards.items.map((c) => [c.key, c.role])).toEqual([["sample", "Reviewer"]]);
    const all = projectCardsSchema.parse(await (await send(owner, "GET", "/api/projects")).json());
    expect(all.items.map((c) => [c.key, c.role]).sort()).toEqual([["other", "Owner"], ["sample", "Owner"]]);
  });

  it("a role without `view` sees nothing, even on a project it is on", async () => {
    const ci = await withRole("Cee Eye", "CI");
    expect(projectCardsSchema.parse(await (await send(ci, "GET", "/api/projects")).json()).items).toEqual([]);
    expect((await send(ci, "GET", "/api/projects/sample")).status).toBe(404);
  });

  it("a Reviewer comments and replies, and is told in plain words what their role does not let them do", async () => {
    const rita = await withRole("Rita Reviewer", "Reviewer");
    const theirs = await newComment(rita);
    expect(theirs.author.name).toBe("Rita Reviewer");
    expect((await send(rita, "POST", `/api/comments/${theirs.number}/replies`, { text: "One more thing." })).status).toBe(201);
    expect(await refusal(await send(rita, "POST", `/api/comments/${theirs.number}/status`, { action: "claim" }), 403)).toBe(
      "Your role on this project does not let you claim comments or let go of them. Ask one of its admins if you need to.",
    );
    expect(await refusal(await send(rita, "POST", `/api/comments/${theirs.number}/status`, { action: "answer", text: "Yes." }), 403)).toBe(
      "Your role on this project does not let you answer questions. Ask one of its admins if you need to.",
    );
    expect(await refusal(await send(rita, "POST", `/api/comments/${theirs.number}/fix`, { commit: COMMIT, note: "Done." }), 403)).toBe(
      "Your role on this project does not let you mark comments fixed. Ask one of its admins if you need to.",
    );
    // A refusal changes nothing.
    expect(commentSchema.parse(await (await send(rita, "GET", `/api/comments/${theirs.number}`)).json()).status).toBe("open");
  });

  it("only the comment's author, or an Owner or Admin, accepts or reopens it; never whoever answered it (D-153, D-182)", async () => {
    const rita = await withRole("Rita Reviewer", "Reviewer");
    const dev = await withRole("Dan Developer", "Developer");
    const ada = await withRole("Ada Admin", "Admin");
    const theirs = await newComment(rita);
    const others = await newComment(owner);
    const devs = await newComment(dev);
    for (const c of [theirs, others, devs]) expect((await send(dev, "POST", `/api/comments/${c.number}/status`, { action: "answer", text: "Yes." })).status).toBe(200);
    // Whoever answered cannot check their own answer on someone else's comment, nor can another Reviewer.
    for (const [who, c] of [[dev, others], [dev, theirs], [rita, others]] as const) {
      expect(await refusal(await send(who, "POST", `/api/comments/${c.number}/status`, { action: "accept" }), 403)).toBe(`Only whoever made ${c.number}, or an Owner or Admin, can accept it.`);
      expect(await refusal(await send(who, "POST", `/api/comments/${c.number}/status`, { action: "reopen", text: "Not right." }), 403)).toBe(`Only whoever made ${c.number}, or an Owner or Admin, can reopen it.`);
    }
    expect(commentSchema.parse(await (await send(rita, "GET", `/api/comments/${others.number}`)).json()).status).toBe("answered");
    // The author does, whatever their role; so do an Admin and the Owner, on anyone's.
    expect(commentSchema.parse(await (await send(rita, "POST", `/api/comments/${theirs.number}/status`, { action: "accept" })).json()).status).toBe("accepted");
    expect(commentSchema.parse(await (await send(dev, "POST", `/api/comments/${devs.number}/status`, { action: "reopen", text: "Still wrong." })).json()).status).toBe("reopened");
    expect(commentSchema.parse(await (await send(ada, "POST", `/api/comments/${others.number}/status`, { action: "reopen", text: "The answer missed a case." })).json()).status).toBe("reopened");
    expect((await send(dev, "POST", `/api/comments/${others.number}/status`, { action: "answer", text: "Now with the case." })).status).toBe(200);
    expect(commentSchema.parse(await (await send(owner, "POST", `/api/comments/${others.number}/status`, { action: "accept" })).json()).status).toBe("accepted");
  });

  it("refuses accepting to a role with neither accept right, even on its own comment (D-182)", async () => {
    expect(await db.store.createRole("sample", { name: "Talker", permissions: ["view", "comment", "reply"] }, owner.person.id)).toMatchObject({ name: "Talker" });
    const tom = await withRole("Tom Talker", "Talker");
    const dev = await withRole("Dan Developer", "Developer");
    const mine = await newComment(tom);
    expect((await send(dev, "POST", `/api/comments/${mine.number}/status`, { action: "answer", text: "Yes." })).status).toBe(200);
    expect(await refusal(await send(tom, "POST", `/api/comments/${mine.number}/status`, { action: "accept" }), 403)).toBe(
      "Your role on this project does not let you accept fixes or reopen comments. Ask one of its admins if you need to.",
    );
    // Acting on anyone's comment with only accept_own still checks only one's own.
    expect(await db.store.createRole("sample", { name: "Lead reviewer", permissions: ["view", "comment", "reply", "release_any", "accept_own"] }, owner.person.id)).toMatchObject({ name: "Lead reviewer" });
    const lea = await withRole("Lea Lead", "Lead reviewer");
    expect(await refusal(await send(lea, "POST", `/api/comments/${mine.number}/status`, { action: "accept" }), 403)).toBe(`Only whoever made ${mine.number}, or an Owner or Admin, can accept it.`);
  });

  it("says what they may do on the project, for the inbox to show only those actions", async () => {
    const rita = await withRole("Rita Reviewer", "Reviewer");
    expect(projectAccessSchema.parse(await (await send(rita, "GET", "/api/projects/sample/access")).json())).toEqual({
      project: { key: "sample", name: "Fernleaf Goods (sample app)", app_address: "http://localhost:3461", app_addresses: ["http://localhost:3461", "http://127.0.0.1:3461"] },
      role: "Reviewer",
      permissions: ["view", "comment", "reply", "accept_own", "pass_on"],
      space: null, // told only to those who manage the settings (9.5)
      extras_most: 5,
      appearance: { theme: "computer", accent: null, tint: false }, // theirs (D-180)
      colours: null,
    });
    expect(projectAccessSchema.parse(await (await send(owner, "GET", "/api/projects/other/access")).json()).role).toBe("Owner");
  });

  it("a Developer works on comments but lets go only of their own claims; an Admin may let go of anyone's", async () => {
    const dev = await withRole("Dana Developer", "Developer");
    const other = await withRole("Dele Developer", "Developer");
    const admin = await withRole("Ade Admin", "Admin");
    const question = await newComment(owner);
    expect((await send(dev, "POST", `/api/comments/${question.number}/status`, { action: "claim" })).status).toBe(200);
    expect(await refusal(await send(other, "POST", `/api/comments/${question.number}/status`, { action: "unclaim" }), 403)).toBe(
      `Only whoever claimed ${question.number} can let it go.`,
    );
    const let_go = commentSchema.parse(await (await send(admin, "POST", `/api/comments/${question.number}/status`, { action: "unclaim" })).json());
    expect(let_go).toMatchObject({ status: "open", claimed_by: null });
    expect((await send(dev, "POST", `/api/comments/${question.number}/status`, { action: "answer", text: "Yes, it can." })).status).toBe(200);
  });

  it("a changed role counts on the very next request, and someone taken off a project no longer sees it", async () => {
    const rita = await withRole("Rita Reviewer", "Reviewer");
    const open = await newComment(owner);
    expect((await send(rita, "POST", `/api/comments/${open.number}/status`, { action: "claim" })).status).toBe(403);
    expect(await db.store.giveRole({ projectKey: "sample", personId: rita.person.id, roleName: "Developer", by: owner.person.id })).toBe("changed");
    expect((await send(rita, "POST", `/api/comments/${open.number}/status`, { action: "claim" })).status).toBe(200);
    expect(await db.store.removeMember("sample", rita.person.id, owner.person.id)).toBe(true);
    expect((await send(rita, "GET", `/api/comments/${open.number}`)).status).toBe(404);
    expect(projectCardsSchema.parse(await (await send(rita, "GET", "/api/projects")).json()).items).toEqual([]);
  });

  it("only an Owner reads the changes above projects", async () => {
    const admin = await withRole("Ade Admin", "Admin");
    expect(await refusal(await send(admin, "GET", "/api/changes"), 403)).toBe("Only an Owner may do this.");
    expect((await send(owner, "GET", "/api/changes")).status).toBe(200);
  });
});

describe("the roles a project has", () => {
  it("every project starts with the six default roles, made once", async () => {
    await db.store.saveProject({ key: "fresh", name: "Fresh", allowedOrigins: [], sharedFolders: [] });
    await db.store.saveProject({ key: "fresh", name: "Fresh again", allowedOrigins: [], sharedFolders: [] });
    const rows = (await db.store.projectRoles("fresh")).sort((a, b) => a.name.localeCompare(b.name));
    expect(rows.map((r) => r.name)).toEqual(["Admin", "Agent", "CI", "Developer", "Full agent", "Reviewer"]);
    for (const r of DEFAULT_ROLES) expect(rows.find((row) => row.key === r.key)?.permissions).toEqual([...r.permissions]);
  });

  it("a project made before roles gets them when the server next starts", async () => {
    await db.arrange.deleteRoles("fresh");
    expect(await db.store.projectRoles("fresh")).toHaveLength(0);
    await db.store.saveProject({ key: "fresh", name: "Fresh", allowedOrigins: [], sharedFolders: [] });
    expect(await db.store.projectRoles("fresh")).toHaveLength(DEFAULT_ROLES.length);
  });

  it("a default role a project deleted stays deleted when the server starts again", async () => {
    await db.store.saveProject({ key: "trimmed", name: "Trimmed", allowedOrigins: [], sharedFolders: [] });
    await db.arrange.deleteRoles("trimmed", "ci");
    await db.store.saveProject({ key: "trimmed", name: "Trimmed", allowedOrigins: [], sharedFolders: [] });
    const left = await db.store.projectRoles("trimmed");
    expect(left.map((r) => r.key)).not.toContain("ci");
    expect(left).toHaveLength(DEFAULT_ROLES.length - 1);
  });

  it("giving someone the role they have changes and records nothing; a role the project lacks is refused", async () => {
    const dev = await withRole("Dana Developer", "Developer");
    expect(await db.store.giveRole({ projectKey: "sample", personId: dev.person.id, roleName: "Developer", by: owner.person.id })).toBe("same");
    expect(await db.store.giveRole({ projectKey: "sample", personId: dev.person.id, roleName: "Wizard", by: owner.person.id })).toBe("no_role");
    expect(await db.store.giveRole({ projectKey: "nowhere", personId: dev.person.id, roleName: "Developer", by: owner.person.id })).toBe("no_project");
    const record = changesSchema.parse(await (await send(owner, "GET", "/api/projects/sample/changes?limit=100")).json());
    expect(record.items.filter((c) => c.about?.name === "Dana Developer" && c.about.email === dev.person.email)).toHaveLength(1);
  });
});

describe("the record of changes", () => {
  it("records who gave, changed and took away a role, newest first, and only those who manage people read it", async () => {
    const kemi = await withRole("Kemi Kept", "Reviewer", "other");
    await db.store.giveRole({ projectKey: "other", personId: kemi.person.id, roleName: "Developer", by: owner.person.id });
    await db.store.removeMember("other", kemi.person.id, null);
    const record = changesSchema.parse(await (await send(owner, "GET", "/api/projects/other/changes")).json());
    const about = { name: "Kemi Kept", email: kemi.person.email };
    expect(record.items.slice(0, 3)).toMatchObject([
      { what: "removed", by: null, about, project: "other", role: "Developer", before: null },
      { what: "role_changed", by: { name: "Olu Owner" }, about, project: "other", role: "Developer", before: "Reviewer" },
      { what: "role_given", by: { name: "Olu Owner" }, about, project: "other", role: "Reviewer", before: null },
    ]);
    const dev = await withRole("Dana Developer", "Developer", "other");
    expect(await refusal(await send(dev, "GET", "/api/projects/other/changes"), 403)).toBe(
      "Your role on this project does not let you see or change this project's people. Ask one of its admins if you need to.",
    );
    const admin = await withRole("Ade Admin", "Admin", "other");
    expect((await send(admin, "GET", "/api/projects/other/changes")).status).toBe(200);
  });

  it("pages the record by cursor, never repeating or skipping an entry", async () => {
    const people = await Promise.all(["P1", "P2", "P3", "P4", "P5"].map((n) => someone(n)));
    await db.store.saveProject({ key: "paged", name: "Paged", allowedOrigins: [], sharedFolders: [] });
    for (const p of people) await db.store.giveRole({ projectKey: "paged", personId: p.person.id, roleName: "Reviewer", by: owner.person.id });
    const seen: string[] = [];
    let next: string | null = null;
    do {
      const page = changesSchema.parse(await (await send(owner, "GET", `/api/projects/paged/changes?limit=2${next ? `&next=${next}` : ""}`)).json());
      seen.push(...page.items.map((c) => c.about!.name));
      next = page.next;
    } while (next);
    expect(seen).toEqual(["P5", "P4", "P3", "P2", "P1"]);
    expect((await send(owner, "GET", "/api/projects/paged/changes?next=x9")).status).toBe(400);
  });

  it("records the first Owner, and the server machine's commands, above projects", async () => {
    const helper = await someone("Hana Helper");
    expect((await makeOwner(db.store, helper.person.email)).ok).toBe(true);
    expect((await resetPassword(db.store, SERVER, helper.person.email)).ok).toBe(true);
    const record = changesSchema.parse(await (await send(owner, "GET", "/api/changes")).json());
    const about = { name: "Hana Helper", email: helper.person.email };
    expect(record.items.slice(0, 2)).toMatchObject([
      { what: "password_link", by: null, about, project: null },
      { what: "made_owner", by: null, about, project: null },
    ]);
    expect(record.items.at(-1)).toMatchObject({ what: "first_owner", by: { name: "Olu Owner" }, about: { name: "Olu Owner" }, project: null });
  });
});
