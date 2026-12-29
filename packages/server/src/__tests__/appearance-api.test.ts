// A person's appearance (D-180): light or dark and their main colour, kept with them on the server
// so the inbox and the widget follow one choice. Each person sees and changes only their own: the
// inbox through /api/me/appearance, the widget through the project it is signed in for. Keys, being
// agents', have none. Against a real database, in team mode and in local mode.
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { apiErrorSchema, authStateSchema, keyMadeSchema, projectAccessSchema, widgetTokenSchema, type Appearance } from "@pinpointjs/shared";
import { appearanceVariables } from "@pinpointjs/shared/appearance";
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
let team: PinpointApp;
let local: PinpointApp;
let owner: Someone;
let localPerson: PersonRecord;

type Someone = { person: PersonRecord; cookie: string };

async function someone(name: string): Promise<Someone> {
  const email = `${name.toLowerCase().replace(/\s+/g, ".")}.${crypto.randomBytes(3).toString("hex")}@example.com`;
  const person = await db.store.savePerson(email, name);
  const cookie = newToken();
  await db.store.createSession(person.id, tokenHash(cookie), new Date(Date.now() + 86_400_000));
  expect(await db.store.giveRole({ projectKey: "sample", personId: person.id, roleName: "Developer", by: owner.person.id })).toBe("given");
  return { person, cookie };
}

function send(app: PinpointApp, who: Someone | null, method: string, pathname: string, body?: unknown, bearer?: string) {
  const headers: Record<string, string> = {};
  if (who) headers.Cookie = `${SESSION_COOKIE}=${who.cookie}`;
  if (bearer) {
    headers.Authorization = `Bearer ${bearer}`;
    headers.Origin = APP;
  }
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return app.request(pathname, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}

async function refusal(response: Response, status: number): Promise<string> {
  const text = await response.text();
  expect(response.status, text).toBe(status);
  return apiErrorSchema.parse(JSON.parse(text)).error.message;
}

const stateOf = async (app: PinpointApp, who: Someone | null) => authStateSchema.parse(await (await send(app, who, "GET", "/api/auth/state")).json());
const accessOf = async (who: Someone | null, bearer?: string) => projectAccessSchema.parse(await (await send(team, bearer ? null : who, "GET", "/api/projects/sample/access", undefined, bearer)).json());
async function save(who: Someone, appearance: unknown) {
  const saved = await send(team, who, "PUT", "/api/me/appearance", appearance);
  expect(saved.status, await saved.clone().text()).toBe(200);
  return (await saved.json()) as Appearance;
}

beforeAll(async () => {
  db = await freshStore();
  await seedProjects(db.store);
  localPerson = await db.store.savePerson("reviewer@localhost", "Local reviewer");
  const agent = await db.store.savePerson("agent@localhost", "Agent");
  const nowhere = path.join(os.tmpdir(), "pinpoint-no-pictures");
  const deps = { setupCode: new SetupCode(null), store: db.store, pictures: new DiskStorage(nowhere), secret: crypto.randomBytes(32), publicUrl: SERVER, widgetDir: nowhere, author: localPerson, agent };
  team = makeApp({ ...deps, mode: "team" });
  local = makeApp({ ...deps, mode: "local" });
  const made = await db.store.createFirstOwner({ email: "owner@example.com", name: "Olu Owner", passwordHash: "hash" });
  if (!("person" in made)) throw new Error("no owner");
  const cookie = newToken();
  await db.store.createSession(made.person.id, tokenHash(cookie), new Date(Date.now() + 86_400_000));
  owner = { person: made.person, cookie };
});

afterAll(async () => {
  await db?.drop();
});

describe("a person's appearance (D-180)", () => {
  it("is like the computer, in Pinpoint's own colour, until the person chooses", async () => {
    const ada = await someone("Ada Default");
    expect((await stateOf(team, ada)).appearance).toEqual({ theme: "computer", accent: null, tint: false });
    expect((await accessOf(ada)).appearance).toEqual({ theme: "computer", accent: null, tint: false });
    // Signed out: nobody's.
    expect((await stateOf(team, null)).appearance).toBeUndefined();
  });

  it("keeps what the person chose, for them alone, and goes back to the default on request", async () => {
    const bea = await someone("Bea Brand");
    const cal = await someone("Cal Calm");
    expect(await save(bea, { theme: "dark", accent: "#E4572E" })).toEqual({ theme: "dark", accent: "#e4572e", tint: false });
    expect((await stateOf(team, bea)).appearance).toEqual({ theme: "dark", accent: "#e4572e", tint: false });
    expect((await accessOf(bea)).appearance).toEqual({ theme: "dark", accent: "#e4572e", tint: false });
    expect((await stateOf(team, cal)).appearance).toEqual({ theme: "computer", accent: null, tint: false });
    // Reset to default.
    await save(bea, { theme: "computer", accent: null });
    expect((await stateOf(team, bea)).appearance).toEqual({ theme: "computer", accent: null, tint: false });
  });

  it("refuses what is not a colour or a theme, saving nothing", async () => {
    const dee = await someone("Dee Detail");
    await save(dee, { theme: "light", accent: "#123456" });
    expect(await refusal(await send(team, dee, "PUT", "/api/me/appearance", { theme: "light", accent: "red" }), 400)).toMatch(/# and six hexadecimal digits/);
    expect(await refusal(await send(team, dee, "PUT", "/api/me/appearance", { theme: "sepia", accent: null }), 400)).toMatch(/^The appearance was not saved/);
    expect(await refusal(await send(team, dee, "PUT", "/api/me/appearance", { theme: "light" }), 400)).toMatch(/^The appearance was not saved/);
    expect((await stateOf(team, dee)).appearance).toEqual({ theme: "light", accent: "#123456", tint: false });
    expect(await refusal(await send(team, null, "PUT", "/api/me/appearance", { theme: "dark", accent: null }), 401)).toMatch(/Sign in/);
  });

  it("is the same choice in the widget: read with the project's access, changed through the project, seen in the inbox", async () => {
    const eve = await someone("Eve Everywhere");
    const made = await send(team, eve, "POST", "/api/widget-token", { project: "sample", origin: APP });
    expect(made.status, await made.clone().text()).toBe(201);
    const { token } = widgetTokenSchema.parse(await made.json());
    await save(eve, { theme: "light", accent: "#0f766e" });
    expect((await accessOf(null, token)).appearance).toEqual({ theme: "light", accent: "#0f766e", tint: false });
    const changed = await send(team, null, "PUT", "/api/projects/sample/appearance", { theme: "dark", accent: "#0f766e" }, token);
    expect(changed.status, await changed.clone().text()).toBe(200);
    expect((await stateOf(team, eve)).appearance).toEqual({ theme: "dark", accent: "#0f766e", tint: false });
    // The widget's sign-in works on its project only, and not on the inbox's own route.
    expect(await refusal(await send(team, null, "PUT", "/api/me/appearance", { theme: "light", accent: null }, token), 403)).toMatch(/widget cannot/);
  });

  it("colours the page too when the person switches it on, kept when the widget changes light or dark (D-183)", async () => {
    const gus = await someone("Gus Green");
    expect(await save(gus, { theme: "light", accent: "#15803d", tint: true })).toEqual({ theme: "light", accent: "#15803d", tint: true });
    const access = await accessOf(gus);
    expect(access.appearance).toEqual({ theme: "light", accent: "#15803d", tint: true });
    expect(access.colours).toEqual(appearanceVariables("#15803d", true));
    expect(access.colours?.page).toMatch(/^light-dark\(#[0-9a-f]{6}, #[0-9a-f]{6}\)$/);
    // The widget sends light or dark and the colour only: the tint stays.
    const made = await send(team, gus, "POST", "/api/widget-token", { project: "sample", origin: APP });
    const { token } = widgetTokenSchema.parse(await made.json());
    expect((await send(team, null, "PUT", "/api/projects/sample/appearance", { theme: "dark", accent: "#15803d" }, token)).status).toBe(200);
    expect((await stateOf(team, gus)).appearance).toEqual({ theme: "dark", accent: "#15803d", tint: true });
    // Switched off: the main colour's variables only.
    await save(gus, { theme: "dark", accent: "#15803d", tint: false });
    expect((await accessOf(gus)).colours).toEqual(appearanceVariables("#15803d", false));
  });

  it("is not for keys", async () => {
    const fay = await someone("Fay Keyholder");
    const made = await send(team, fay, "POST", "/api/projects/sample/keys", { name: "Agent key", role: "Agent", ends_in_days: null });
    expect(made.status, await made.clone().text()).toBe(201);
    const { token } = keyMadeSchema.parse(await made.json());
    expect(await refusal(await send(team, null, "PUT", "/api/projects/sample/appearance", { theme: "dark", accent: null }, token), 403)).toMatch(/key cannot/);
    expect((await stateOf(team, fay)).appearance).toEqual({ theme: "computer", accent: null, tint: false });
  });

  it("belongs to the local person in local mode, with no sign-in", async () => {
    const saved = await send(local, null, "PUT", "/api/me/appearance", { theme: "dark", accent: "#7c3aed" });
    expect(saved.status, await saved.clone().text()).toBe(200);
    expect((await stateOf(local, null)).appearance).toEqual({ theme: "dark", accent: "#7c3aed", tint: false });
    expect(await db.store.appearanceOf(localPerson.id)).toEqual({ theme: "dark", accent: "#7c3aed", tint: false });
  });
});
