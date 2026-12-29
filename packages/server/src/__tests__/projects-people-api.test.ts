// Projects and people (design.md 11.3, 11.6; M3 step 3, D-100, D-103): adding and deleting a
// project, its people page, invites from making to joining, changing and removing people, the
// project's own roles, its settings, and the limits on each. Against a real database, team mode.
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import {
  apiErrorSchema,
  changesSchema,
  inviteMadeSchema,
  inviteSchema,
  joinedSchema,
  peopleSchema,
  projectCardsSchema,
  projectSettingsOutSchema,
  rolesSchema,
  type People,
} from "@pinpointjs/shared";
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
const PASSWORD = "correct horse battery";

let db: StoreUnderTest;
let app: PinpointApp;
let localApp: PinpointApp;
let owner: Someone;

type Someone = { person: PersonRecord; cookie: string };

async function someone(name: string): Promise<Someone> {
  const email = `${name.toLowerCase().replace(/\s+/g, ".")}.${crypto.randomBytes(3).toString("hex")}@example.com`;
  const person = await db.store.savePerson(email, name);
  const cookie = newToken();
  await db.store.createSession(person.id, tokenHash(cookie), new Date(Date.now() + 86_400_000));
  return { person, cookie };
}

async function withRole(name: string, roleName: string, project: string): Promise<Someone> {
  const made = await someone(name);
  expect(await db.store.giveRole({ projectKey: project, personId: made.person.id, roleName, by: null })).toBe("given");
  return made;
}

function send(who: Someone | null, method: string, pathname: string, body?: unknown, on: PinpointApp = app) {
  const headers: Record<string, string> = {};
  if (who) headers.Cookie = `${SESSION_COOKIE}=${who.cookie}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return on.request(pathname, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}

async function ok<T>(response: Response, schema: { parse: (v: unknown) => T }, status = 200): Promise<T> {
  const text = await response.text();
  expect(response.status, text).toBe(status);
  return schema.parse(JSON.parse(text));
}

async function refusal(response: Response, status: number): Promise<string> {
  const text = await response.text();
  expect(response.status, text).toBe(status);
  return apiErrorSchema.parse(JSON.parse(text)).error.message;
}

const done = async (response: Response) => expect(response.status, await response.clone().text()).toBe(204);

let made = 0;
// A new project, added by the Owner, with a key no other test uses.
async function newProject(name = "Corner Shop"): Promise<string> {
  const key = `shop-${++made}`;
  await ok(await send(owner, "POST", "/api/projects", { name, key, allowed_origins: [`http://localhost:${4000 + made}`], shared_folders: ["src/components"] }), { parse: (v) => v }, 201);
  return key;
}

const peopleOf = async (who: Someone, key: string): Promise<People> => ok(await send(who, "GET", `/api/projects/${key}/people`), peopleSchema);
const codeOf = (link: string) => link.slice(link.lastIndexOf("/") + 1);

async function inviteLink(who: Someone, key: string, role = "Developer"): Promise<string> {
  return (await ok(await send(who, "POST", `/api/projects/${key}/invites`, { role }), inviteMadeSchema, 201)).link;
}

beforeAll(async () => {
  db = await freshStore();
  await seedProjects(db.store);
  const local = await db.store.savePerson("reviewer@localhost", "Local reviewer");
  const agent = await db.store.savePerson("agent@localhost", "Agent");
  const nowhere = path.join(os.tmpdir(), "pinpoint-no-pictures");
  const deps = { store: db.store, pictures: new DiskStorage(nowhere), secret: crypto.randomBytes(32), publicUrl: SERVER, widgetDir: nowhere, author: local, agent };
  app = makeApp({ ...deps, mode: "team", setupCode: new SetupCode(null) });
  localApp = makeApp({ ...deps, mode: "local" });
  const first = await db.store.createFirstOwner({ email: "owner@example.com", name: "Olu Owner", passwordHash: "hash" });
  if (!("person" in first)) throw new Error("no owner");
  const cookie = newToken();
  await db.store.createSession(first.person.id, tokenHash(cookie), new Date(Date.now() + 86_400_000));
  owner = { person: first.person, cookie };
});

afterAll(async () => {
  await db?.drop();
});

describe("adding a project", () => {
  it("an Owner adds one: it has the default roles, its maker is its Admin, and it is recorded", async () => {
    const key = await newProject("Fernleaf Bank");
    const people = await peopleOf(owner, key);
    expect(people.project).toEqual({ key, name: "Fernleaf Bank" });
    expect(people.members.map((m) => [m.name, m.role, m.you])).toEqual([["Olu Owner", "Admin", true]]);
    // Roles for keys are not offered for people.
    expect(people.roles.map((r) => r.name)).toEqual(["Admin", "Developer", "Reviewer"]);
    const record = await ok(await send(owner, "GET", `/api/projects/${key}/changes`), changesSchema);
    expect(record.items.map((c) => [c.what, c.role])).toEqual([
      ["role_given", "Admin"],
      ["project_made", null],
    ]);
    // Its address may now call the API from a browser (CORS, design.md 11.5).
    const preflight = await app.request(`/api/projects/${key}/comments`, { method: "OPTIONS", headers: { Origin: `http://localhost:${4000 + made}`, "Access-Control-Request-Method": "POST" } });
    expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe(`http://localhost:${4000 + made}`);
  });

  it("refuses a key in use, an address with a path, and anyone not an Owner", async () => {
    const key = await newProject();
    expect(await refusal(await send(owner, "POST", "/api/projects", { name: "Again", key, allowed_origins: ["http://localhost:1"], shared_folders: [] }), 409)).toBe(
      `A project with the key "${key}" exists already. Choose another key.`,
    );
    expect(await refusal(await send(owner, "POST", "/api/projects", { name: "X", key: "x-1", allowed_origins: ["http://localhost:3000/app"], shared_folders: [] }), 400)).toBe(
      "The project was not added. allowed_origins.0: write it like http://localhost:3000 or https://app.example.com, with nothing after the port.",
    );
    const admin = await withRole("Ade Admin", "Admin", key);
    expect(await refusal(await send(admin, "POST", "/api/projects", { name: "Mine", key: "mine", allowed_origins: ["http://localhost:1"], shared_folders: [] }), 403)).toBe("Only an Owner may do this.");
  });

  it("asks an Owner who is the only one for a second; nobody else is asked", async () => {
    const lone = projectCardsSchema.parse(await (await send(owner, "GET", "/api/projects")).json());
    expect(lone.sole_owner).toBe(true);
    const second = await someone("Second Owner");
    await db.store.makeOwner(second.person.email, null);
    expect(projectCardsSchema.parse(await (await send(owner, "GET", "/api/projects")).json()).sole_owner).toBe(false);
    await db.arrange.unmakeOwner(second.person.id);
    const dev = await someone("Plain Person");
    expect(projectCardsSchema.parse(await (await send(dev, "GET", "/api/projects")).json()).sole_owner).toBe(false);
  });
});

describe("a project's people", () => {
  it("needs `people`, and says whom this person may change and which roles they may give", async () => {
    const key = await newProject();
    const admin = await withRole("Ade Admin", "Admin", key);
    const rita = await withRole("Rita Reviewer", "Reviewer", key);
    const dev = await withRole("Dana Developer", "Developer", key);
    expect((await send(dev, "GET", `/api/projects/${key}/people`)).status).toBe(403);
    const seen = await peopleOf(admin, key);
    const row = (name: string) => seen.members.find((m) => m.name === name)!;
    expect(row("Ade Admin")).toMatchObject({ you: true, why_not: "You cannot change your own role or remove yourself. Ask another admin of this project." });
    expect(row("Olu Owner").why_not).toBe("Only an Owner may change or remove an Admin.");
    expect(row("Rita Reviewer").why_not).toBeNull();
    expect(seen.roles).toEqual([
      { name: "Admin", givable: false },
      { name: "Developer", givable: true },
      { name: "Reviewer", givable: true },
    ]);
    expect(rita.person.id).toBe(row("Rita Reviewer").id);
  });

  it("changes a role within the limits, and records it", async () => {
    const key = await newProject();
    const admin = await withRole("Ade Admin", "Admin", key);
    const rita = await withRole("Rita Reviewer", "Reviewer", key);
    await done(await send(admin, "PUT", `/api/projects/${key}/people/${rita.person.id}`, { role: "Developer" }));
    expect((await peopleOf(owner, key)).members.find((m) => m.name === "Rita Reviewer")?.role).toBe("Developer");
    expect(await refusal(await send(admin, "PUT", `/api/projects/${key}/people/${rita.person.id}`, { role: "Admin" }), 403)).toBe("Only an Owner may make someone an Admin.");
    expect(await refusal(await send(admin, "PUT", `/api/projects/${key}/people/${admin.person.id}`, { role: "Reviewer" }), 403)).toBe(
      "You cannot change your own role or remove yourself. Ask another admin of this project.",
    );
    expect(await refusal(await send(admin, "PUT", `/api/projects/${key}/people/${owner.person.id}`, { role: "Reviewer" }), 403)).toBe("Only an Owner may change or remove an Admin.");
    expect(await refusal(await send(admin, "PUT", `/api/projects/${key}/people/${rita.person.id}`, { role: "Agent" }), 400)).toBe('This project has no role called "Agent" for people.');
    expect(await refusal(await send(admin, "PUT", `/api/projects/${key}/people/${crypto.randomUUID()}`, { role: "Developer" }), 404)).toBe("This person is not on the project.");
    // An Owner may make an Admin.
    await done(await send(owner, "PUT", `/api/projects/${key}/people/${rita.person.id}`, { role: "Admin" }));
    const record = await ok(await send(owner, "GET", `/api/projects/${key}/changes`), changesSchema);
    expect(record.items.slice(0, 2).map((c) => [c.what, c.role, c.before, c.by?.name])).toEqual([
      ["role_changed", "Admin", "Developer", "Olu Owner"],
      ["role_changed", "Developer", "Reviewer", "Ade Admin"],
    ]);
  });

  it("removes someone, who then no longer sees the project; nobody removes themselves", async () => {
    const key = await newProject();
    const admin = await withRole("Ade Admin", "Admin", key);
    const rita = await withRole("Rita Reviewer", "Reviewer", key);
    expect((await send(rita, "GET", `/api/projects/${key}`)).status).toBe(200);
    await done(await send(admin, "DELETE", `/api/projects/${key}/people/${rita.person.id}`));
    expect((await send(rita, "GET", `/api/projects/${key}`)).status).toBe(404);
    expect((await send(admin, "DELETE", `/api/projects/${key}/people/${admin.person.id}`)).status).toBe(403);
  });
});

describe("invites", () => {
  it("someone new joins from the link, is signed in, and the link works once", async () => {
    const key = await newProject("Joiners");
    const admin = await withRole("Ade Admin", "Admin", key);
    const link = await inviteLink(admin, key);
    expect(link).toMatch(new RegExp(`^${SERVER}/inbox/invite/[A-Za-z0-9_-]{43}$`));
    const code = codeOf(link);
    const seen = await ok(await send(null, "GET", `/api/invites/${code}`), inviteSchema);
    expect(seen).toMatchObject({ project: { key, name: "Joiners" }, role: "Developer", invited_by: { name: "Ade Admin" } });
    expect(new Date(seen.expires_at).getTime() - Date.now()).toBeGreaterThan(6.9 * 86_400_000);
    expect((await peopleOf(admin, key)).invites.map((i) => [i.role, i.made_by?.name])).toEqual([["Developer", "Ade Admin"]]);

    const joining = await send(null, "POST", `/api/invites/${code}/accept`, { name: "Nia New", email: "nia@example.com", password: PASSWORD });
    const joined = await ok(joining.clone(), joinedSchema, 201);
    expect(joined).toMatchObject({ project: key, person: { name: "Nia New", email: "nia@example.com", owner: false } });
    const cookie = /pinpoint_session=([^;]+)/.exec(joining.headers.get("Set-Cookie") ?? "")?.[1];
    expect(cookie).toBeTruthy();
    const nia = { person: { id: joined.person.id, name: "Nia New", email: "nia@example.com" }, cookie: cookie! };
    expect(projectCardsSchema.parse(await (await send(nia, "GET", "/api/projects")).json()).items.map((c) => [c.key, c.role])).toEqual([[key, "Developer"]]);

    expect(await refusal(await send(null, "GET", `/api/invites/${code}`), 404)).toBe("This invite has been used, cancelled or has expired. Ask whoever sent it for a new one.");
    expect((await send(null, "POST", `/api/invites/${code}/accept`, { name: "Late", email: "late@example.com", password: PASSWORD })).status).toBe(404);
    expect((await peopleOf(admin, key)).invites).toEqual([]);
    const record = await ok(await send(owner, "GET", `/api/projects/${key}/changes`), changesSchema);
    expect(record.items.slice(0, 2).map((c) => [c.what, c.role, c.by?.name])).toEqual([
      ["joined", "Developer", "Nia New"],
      ["invited", "Developer", "Ade Admin"],
    ]);
  });

  it("someone signed in joins with their own account; someone on the project already is told, and the link is kept", async () => {
    const key = await newProject();
    const link = codeOf(await inviteLink(owner, key, "Reviewer"));
    const member = await withRole("Mo Member", "Developer", key);
    expect(await refusal(await send(member, "POST", `/api/invites/${link}/accept`), 409)).toBe(`You are on Corner Shop already, as Developer.`);
    const kemi = await someone("Kemi Elsewhere");
    const joined = await ok(await send(kemi, "POST", `/api/invites/${link}/accept`), joinedSchema, 200);
    expect(joined.person.id).toBe(kemi.person.id);
    expect((await peopleOf(owner, key)).members.find((m) => m.id === kemi.person.id)?.role).toBe("Reviewer");
  });

  it("refuses an email that can sign in already, and checks the new person's details", async () => {
    const key = await newProject();
    const code = codeOf(await inviteLink(owner, key));
    expect(await refusal(await send(null, "POST", `/api/invites/${code}/accept`, { name: "Olu", email: "owner@example.com", password: PASSWORD }), 409)).toBe(
      "Someone with this email can already sign in. Sign in first, then open the invite link again.",
    );
    expect((await send(null, "POST", `/api/invites/${code}/accept`, { name: "Short", email: "short@example.com", password: "short" })).status).toBe(400);
    expect((await send(null, "GET", `/api/invites/${code}`)).status).toBe(200);
  });

  it("a cancelled or expired invite no longer works", async () => {
    const key = await newProject();
    const code = codeOf(await inviteLink(owner, key));
    const [waiting] = (await peopleOf(owner, key)).invites;
    await done(await send(owner, "DELETE", `/api/projects/${key}/invites/${waiting!.id}`));
    expect((await send(null, "GET", `/api/invites/${code}`)).status).toBe(404);
    expect((await send(owner, "DELETE", `/api/projects/${key}/invites/${waiting!.id}`)).status).toBe(404);
    const old = codeOf(await inviteLink(owner, key));
    await db.arrange.expireInvite(tokenHash(old));
    expect((await send(null, "GET", `/api/invites/${old}`)).status).toBe(404);
    expect((await peopleOf(owner, key)).invites).toEqual([]);
    const record = await ok(await send(owner, "GET", `/api/projects/${key}/changes`), changesSchema);
    expect(record.items.map((c) => c.what)).toContain("invite_cancelled");
  });

  it("a link used twice at the same moment works once", async () => {
    const key = await newProject();
    const code = codeOf(await inviteLink(owner, key));
    const tries = await Promise.all(
      ["a", "b", "c"].map((n) => send(null, "POST", `/api/invites/${code}/accept`, { name: `Racer ${n}`, email: `racer.${n}@example.com`, password: PASSWORD })),
    );
    expect(tries.map((t) => t.status).sort()).toEqual([201, 404, 404]);
    expect((await peopleOf(owner, key)).members.filter((m) => m.name.startsWith("Racer"))).toHaveLength(1);
  });

  it("nobody invites with a role they may not give", async () => {
    const key = await newProject();
    const admin = await withRole("Ade Admin", "Admin", key);
    expect(await refusal(await send(admin, "POST", `/api/projects/${key}/invites`, { role: "Admin" }), 403)).toBe("Only an Owner may make someone an Admin.");
    await ok(await send(owner, "POST", `/api/projects/${key}/roles`, { name: "Helper", permissions: ["view", "people", "comment"] }), { parse: (v) => v }, 201);
    const helper = await withRole("Hal Helper", "Helper", key);
    expect(await refusal(await send(helper, "POST", `/api/projects/${key}/invites`, { role: "Developer" }), 403)).toBe("The Developer role can do things your role cannot, so you cannot give it.");
    expect((await send(helper, "POST", `/api/projects/${key}/invites`, { role: "Helper" })).status).toBe(201);
    // Nor changes or removes someone whose role can do more than theirs.
    const dev = await withRole("Dana Developer", "Developer", key);
    expect((await peopleOf(helper, key)).members.find((m) => m.id === dev.person.id)?.why_not).not.toBeNull();
    expect(await refusal(await send(helper, "DELETE", `/api/projects/${key}/people/${dev.person.id}`), 403)).toBe("This person's role can do things yours cannot, so you cannot change it.");
  });

  it("local mode has nobody to invite", async () => {
    expect(await refusal(await send(null, "POST", "/api/projects/sample/invites", { role: "Developer" }, localApp), 409)).toBe(
      "This server runs in local mode, without sign-in, so there is nobody to invite. Start it in team mode to invite people.",
    );
  });
});

describe("a project's own roles", () => {
  it("are made, changed and deleted by those with `roles`, and a change counts on the next request", async () => {
    const key = await newProject();
    const admin = await withRole("Ade Admin", "Admin", key);
    const made = await ok(await send(admin, "POST", `/api/projects/${key}/roles`, { name: "Designer", permissions: ["view", "comment", "reply"] }), { parse: (v) => v as { id: string } }, 201);
    expect(await refusal(await send(admin, "POST", `/api/projects/${key}/roles`, { name: "Designer", permissions: ["view"] }), 409)).toBe(
      'This project has a role called "Designer" already. Choose another name.',
    );
    const dee = await withRole("Dee Designer", "Designer", key);
    const comment = await (await send(owner, "POST", `/api/projects/${key}/comments`, exampleNewComment({ client_id: crypto.randomUUID() }))).json() as { number: string };
    expect((await send(dee, "POST", `/api/comments/${comment.number}/status`, { action: "claim" })).status).toBe(403);
    // Renamed to the name of another of its roles: refused the same way, and nothing is changed or recorded.
    expect(await refusal(await send(admin, "PUT", `/api/projects/${key}/roles/${made.id}`, { name: "Reviewer", permissions: ["view"] }), 409)).toBe(
      'This project has a role called "Reviewer" already. Choose another name.',
    );
    await done(await send(admin, "PUT", `/api/projects/${key}/roles/${made.id}`, { name: "Design lead", permissions: ["view", "comment", "reply", "claim"] }));
    expect((await send(dee, "POST", `/api/comments/${comment.number}/status`, { action: "claim" })).status).toBe(200);
    expect(await refusal(await send(admin, "DELETE", `/api/projects/${key}/roles/${made.id}`), 409)).toBe("1 person has the Design lead role. To delete it, give them another role first.");
    await done(await send(admin, "PUT", `/api/projects/${key}/people/${dee.person.id}`, { role: "Reviewer" }));
    await done(await send(admin, "DELETE", `/api/projects/${key}/roles/${made.id}`));
    const record = await ok(await send(owner, "GET", `/api/projects/${key}/changes`), changesSchema);
    expect(record.items.filter((c) => c.what.startsWith("role_") && c.what !== "role_given" && c.what !== "role_changed").map((c) => [c.what, c.role, c.before])).toEqual([
      ["role_deleted", "Design lead", null],
      ["role_edited", "Design lead", "Designer"],
      ["role_made", "Designer", null],
    ]);
  });

  it("lists every role with what it holds and how many have it, and what this person may put in one", async () => {
    const key = await newProject();
    await withRole("Rita Reviewer", "Reviewer", key);
    const roles = await ok(await send(owner, "GET", `/api/projects/${key}/roles`), rolesSchema);
    expect(roles.roles.map((r) => [r.name, r.people, r.default_role, r.for_keys])).toEqual([
      ["Admin", 1, true, false],
      ["Developer", 0, true, false],
      ["Full agent", 0, true, true],
      ["Reviewer", 1, true, false],
      ["Agent", 0, true, true],
      ["CI", 0, true, true],
    ]);
    expect(roles.roles.find((r) => r.name === "Admin")?.why_not).toBe("The Admin role always holds everything, so it cannot be changed or deleted.");
    expect(roles.grantable).toHaveLength(16);
  });

  it("nobody puts in a role what they cannot do, changes one that can do more, or changes the Admin role", async () => {
    const key = await newProject();
    await ok(await send(owner, "POST", `/api/projects/${key}/roles`, { name: "Role keeper", permissions: ["view", "roles", "comment"] }), { parse: (v) => v }, 201);
    const keeper = await withRole("Kay Keeper", "Role keeper", key);
    expect(await refusal(await send(keeper, "POST", `/api/projects/${key}/roles`, { name: "Bigger", permissions: ["view", "settings"] }), 403)).toBe(
      "You can only put in a role what your own role lets you do.",
    );
    const roles = await ok(await send(keeper, "GET", `/api/projects/${key}/roles`), rolesSchema);
    const developer = roles.roles.find((r) => r.name === "Developer")!;
    expect(developer.why_not).not.toBeNull();
    expect(roles.grantable).toEqual(["view", "comment", "roles"]);
    expect(await refusal(await send(keeper, "DELETE", `/api/projects/${key}/roles/${developer.id}`), 403)).toBe("The Developer role can do things yours cannot, so you cannot change it.");
    const admin = roles.roles.find((r) => r.name === "Admin")!;
    expect(await refusal(await send(owner, "PUT", `/api/projects/${key}/roles/${admin.id}`, { name: "Admin", permissions: ["view"] }), 403)).toBe(
      "The Admin role always holds everything, so it cannot be changed or deleted.",
    );
    expect((await send(keeper, "POST", `/api/projects/${key}/roles`, { name: "Smaller", permissions: ["view", "comment"] })).status).toBe(201);
  });
});

describe("a project's settings", () => {
  it("are changed by those with `settings`, recorded with what changed, and kept when the server starts again", async () => {
    const key = await newProject();
    const dev = await withRole("Dana Developer", "Developer", key);
    expect((await send(dev, "GET", `/api/projects/${key}/settings`)).status).toBe(403);
    const before = await ok(await send(owner, "GET", `/api/projects/${key}/settings`), projectSettingsOutSchema);
    const after = await ok(
      await send(owner, "PUT", `/api/projects/${key}/settings`, { name: "Corner Shop 2", allowed_origins: [...before.allowed_origins, "https://shop.example.com"], shared_folders: before.shared_folders }),
      projectSettingsOutSchema,
    );
    expect(after).toEqual({ key, name: "Corner Shop 2", allowed_origins: [...before.allowed_origins, "https://shop.example.com"], shared_folders: ["src/components"], limits: before.limits, page_names: [], space_used_bytes: 0 });
    // The same again changes and records nothing.
    await ok(await send(owner, "PUT", `/api/projects/${key}/settings`, { name: after.name, allowed_origins: after.allowed_origins, shared_folders: after.shared_folders }), projectSettingsOutSchema);
    const record = await ok(await send(owner, "GET", `/api/projects/${key}/changes`), changesSchema);
    expect(record.items.filter((c) => c.what === "settings_changed").map((c) => c.note)).toEqual(["name, app addresses"]);
    const preflight = await app.request(`/api/projects/${key}/comments`, { method: "OPTIONS", headers: { Origin: "https://shop.example.com", "Access-Control-Request-Method": "POST" } });
    expect(preflight.headers.get("Access-Control-Allow-Origin")).toBe("https://shop.example.com");
  });

  it("the sample project's changed settings are kept when the server starts again", async () => {
    await ok(await send(owner, "PUT", "/api/projects/sample/settings", { name: "Renamed sample", allowed_origins: ["http://localhost:3461"], shared_folders: [] }), projectSettingsOutSchema);
    await seedProjects(db.store);
    expect(await ok(await send(owner, "GET", "/api/projects/sample/settings"), projectSettingsOutSchema)).toMatchObject({ name: "Renamed sample", shared_folders: [] });
  });
});

describe("deleting a project", () => {
  it("only an Owner deletes one, with all it holds; the record above projects keeps its name", async () => {
    const key = await newProject("Short Lived");
    const admin = await withRole("Ade Admin", "Admin", key);
    expect(await refusal(await send(admin, "DELETE", `/api/projects/${key}`), 403)).toBe("Only an Owner may do this.");
    await send(owner, "POST", `/api/projects/${key}/comments`, exampleNewComment({ client_id: crypto.randomUUID() }));
    await done(await send(owner, "DELETE", `/api/projects/${key}`));
    expect((await send(owner, "GET", `/api/projects/${key}`)).status).toBe(404);
    expect((await send(owner, "DELETE", `/api/projects/${key}`)).status).toBe(404);
    const record = await ok(await send(owner, "GET", "/api/changes"), changesSchema);
    expect(record.items[0]).toMatchObject({ what: "project_deleted", by: { name: "Olu Owner" }, note: `Short Lived (${key})` });
  });
});

// At every start the server saves the author and the projects of its config again (main.ts,
// seed/seed-projects.ts): the saved ones take what changed, and none is added twice.
describe("saved again at start", () => {
  it("keeps one person by email and one project by key, each with what was saved last", async () => {
    const email = `again-${crypto.randomUUID()}@example.com`;
    const first = await db.store.savePerson(email, "Ada Before");
    expect(await db.store.savePerson(email, "Ada After")).toEqual({ ...first, name: "Ada After" });
    const key = `again-${made++}`;
    const project = await db.store.saveProject({ key, name: "Before", allowedOrigins: ["http://localhost:3000"], sharedFolders: [] });
    const again = await db.store.saveProject({ key, name: "After", allowedOrigins: ["http://localhost:4000"], sharedFolders: ["src/ui"] });
    expect(again).toMatchObject({ id: project.id, key, name: "After", allowedOrigins: ["http://localhost:4000"], shared_folders: ["src/ui"] });
  });
});
