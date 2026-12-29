// The limits of design.md 9.5 (D-037, D-119, M3 step 9): comments per person per day, comment
// length, space per project, and how long whole-screen pictures of fixed comments are kept. Local
// mode, like the M2 tests: the local person holds `settings`.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { apiErrorSchema, commentSchema, formatBrief, uploadTicketSchema, type Comment, type ProjectLimits } from "@pinpointjs/shared";
import { projectAccessSchema, projectSettingsOutSchema, type ProjectSettingsOut } from "@pinpointjs/shared/account";
import { exampleNewComment } from "@pinpointjs/shared/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeApp, type PinpointApp } from "../api/app";
import { removeExpiredPictures, untilTomorrow } from "../limits/limits";
import type { PictureStorage } from "../pictures/picture-storage";
import { freshPictures, type PicturesUnderTest } from "./pictures-under-test";
import { freshStore, type StoreUnderTest } from "./store-under-test";

let db: StoreUnderTest;
let app: PinpointApp;
let storage: PictureStorage;
let pictureDir: string;
let pics: PicturesUnderTest;
const DAY_MS = 24 * 60 * 60 * 1000;

beforeAll(async () => {
  db = await freshStore();
  const author = await db.store.savePerson("reviewer@localhost", "Local reviewer");
  const agent = await db.store.savePerson("agent@localhost", "Agent");
  pictureDir = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-limits-"));
  pics = await freshPictures();
  storage = pics.storage;
  app = makeApp({ store: db.store, pictures: storage, secret: crypto.randomBytes(32), publicUrl: "http://localhost:3475", widgetDir: pictureDir, author, agent });
});

afterAll(async () => {
  await pics?.drop();
  await db?.drop();
  if (pictureDir) fs.rmSync(pictureDir, { recursive: true, force: true });
});

const call = (method: string, pathname: string, body?: unknown) =>
  app.request(pathname, { method, headers: { "Content-Type": "application/json" }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });

async function ok(response: Response, status = 200): Promise<unknown> {
  const text = await response.text();
  expect(response.status, text).toBe(status);
  return JSON.parse(text);
}

async function refusal(response: Response, status: number): Promise<{ code: string; message: string }> {
  const text = await response.text();
  expect(response.status, text).toBe(status);
  return apiErrorSchema.parse(JSON.parse(text)).error;
}

// A project of its own for each test, with these limits.
async function projectWith(limits: Partial<ProjectLimits>): Promise<string> {
  const key = `lim${crypto.randomBytes(3).toString("hex")}`;
  await db.store.saveProject({ key, name: "Limits test", allowedOrigins: ["http://localhost:3461"], sharedFolders: [] });
  const project = (await db.store.findProject(key))!;
  await db.store.updateSettings(key, { name: project.name, allowedOrigins: project.allowedOrigins, sharedFolders: [], limits: { ...project.limits, ...limits } }, (await db.store.savePerson("reviewer@localhost", "Local reviewer")).id);
  return key;
}

const send = (key: string, clientId = crypto.randomUUID(), text = "Show this as revenue after refunds.") => call("POST", `/api/projects/${key}/comments`, exampleNewComment({ client_id: clientId, text }));
const read = async (number: string) => commentSchema.parse(await ok(await call("GET", `/api/comments/${number}`)));

const WEBP = (size: number) => new Uint8Array([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBP"), ...new Uint8Array(size - 12)]);
async function upload(number: string, kind: "close_up" | "screen", size = 2000): Promise<Response> {
  const asked = await call("POST", "/api/uploads", { comment: number, kind, width: 10, height: 10, bytes: size, mixed: false, content_type: "image/webp" });
  if (asked.status !== 201) return asked;
  const ticket = uploadTicketSchema.parse(await asked.json());
  return app.request(new URL(ticket.upload_url).pathname, { method: "PUT", body: WEBP(size) });
}

describe("comments per person per day (9.5)", () => {
  it("takes the day's number, refuses the next until the day ends, and never refuses a retry", async () => {
    const key = await projectWith({ comments_per_day: 2 });
    const left = async () => ((await ok(await call("GET", `/api/projects/${key}`))) as { comments_left_today: number | null }).comments_left_today;
    expect(await left()).toBe(2);
    const first = crypto.randomUUID();
    await ok(await send(key, first), 201);
    await ok(await send(key), 201);
    expect(await left()).toBe(0);
    const refused = await refusal(await send(key), 429);
    expect(refused.code).toBe("daily_limit");
    expect(refused.message).toMatch(new RegExp(`^The comment was not saved\\. You have sent 2 comments to ${key.toUpperCase()} today, the most it takes from one person in a day\\. You can send more in \\d+ (hours?|minutes?)\\.$`));
    // The widget sending the first again (its answer was lost) gets it back, not a refusal.
    await ok(await send(key, first), 200);
  });

  it("has none when the project sets none", async () => {
    const key = await projectWith({ comments_per_day: null });
    for (let i = 0; i < 3; i++) await ok(await send(key), 201);
    expect(((await ok(await call("GET", `/api/projects/${key}`))) as { comments_left_today: number | null }).comments_left_today).toBeNull();
  });

  it("says how long until the count starts again", () => {
    const at = (time: string) => untilTomorrow(Date.parse(`2026-12-23T${time}Z`));
    expect(at("19:00:00")).toBe("in 5 hours");
    expect(at("22:30:00")).toBe("in 1 hour");
    expect(at("23:20:00")).toBe("in 40 minutes");
    expect(at("23:59:59")).toBe("in 1 minute");
  });
});

describe("the longest comment (9.5)", () => {
  it("follows the project's setting", async () => {
    const key = await projectWith({ comment_max_chars: 100 });
    expect((await refusal(await send(key, undefined, "x".repeat(101)), 400)).message).toBe("The comment was not saved. It is 101 characters long; this project takes up to 100.");
    await ok(await send(key, undefined, "x".repeat(100)), 201);
  });
});

describe("space per project (9.5)", () => {
  it("keeps the comment and its close-up at the limit, leaving out only the whole-screen picture", async () => {
    const key = await projectWith({});
    // Below what the settings allow, so a test can reach it.
    const project = (await db.store.findProject(key))!;
    await db.store.updateSettings(key, { name: project.name, allowedOrigins: project.allowedOrigins, sharedFolders: [], limits: { ...project.limits, space_limit_bytes: 3000 } }, (await db.store.savePerson("reviewer@localhost", "Local reviewer")).id);
    const made = commentSchema.parse(await ok(await send(key), 201));
    expect((await upload(made.number, "close_up", 2000)).status).toBe(201);
    const left = await refusal(await upload(made.number, "screen", 2000), 409);
    expect(left).toEqual({ code: "no_space", message: `The whole-screen picture was not kept: ${key.toUpperCase()} has used all its space. The comment and its close-up are saved.` });
    // Over the limit, a close-up is still kept: no feedback is lost.
    const next = commentSchema.parse(await ok(await send(key), 201));
    expect((await upload(next.number, "close_up", 2000)).status).toBe(201);

    const saved = await read(made.number);
    expect(saved.pictures.map((p) => p.kind)).toEqual(["close_up"]);
    expect(saved.screen_left_out).toBe("no_space");
    expect(formatBrief(saved)).toContain("The whole-screen picture was not kept: the project had used all its space when it was sent.");
    // Read as it is: the limit set here is below what the settings take.
    const settings = (await ok(await call("GET", `/api/projects/${key}/settings`))) as ProjectSettingsOut;
    expect(settings.space_used_bytes).toBe(4000);
    expect(projectAccessSchema.parse(await ok(await call("GET", `/api/projects/${key}/access`))).space).toEqual({ used_bytes: 4000, limit_bytes: 3000 });
  });
});

describe("whole-screen pictures of fixed comments (9.5)", () => {
  async function fixedWithPictures(key: string): Promise<Comment> {
    const made = commentSchema.parse(await ok(await send(key), 201));
    for (const kind of ["close_up", "screen"] as const) expect((await upload(made.number, kind)).status).toBe(201);
    await ok(await call("POST", `/api/comments/${made.number}/status`, { action: "claim" }));
    await ok(await call("POST", `/api/comments/${made.number}/fix`, { commit: crypto.randomBytes(20).toString("hex"), note: "Done." }));
    return read(made.number);
  }

  it("are removed once the project's days after the fix have passed; the text and close-up stay", async () => {
    const key = await projectWith({ fixed_pictures_keep_days: 1 });
    const fixed = await fixedWithPictures(key);
    const open = commentSchema.parse(await ok(await send(key), 201));
    expect((await upload(open.number, "screen")).status).toBe(201);
    const screen = fixed.pictures.find((p) => p.kind === "screen")!;
    const file = await db.store.findPicture(screen.id);
    expect(await storage.read(file!.storageKey)).not.toBeNull();
    const spaceUsed = async () => ((await ok(await call("GET", `/api/projects/${key}/settings`))) as ProjectSettingsOut).space_used_bytes;
    const used = await spaceUsed();

    expect(await removeExpiredPictures(db.store, storage, Date.now() + DAY_MS / 2)).toBe(0);
    expect(await removeExpiredPictures(db.store, storage, Date.now() + 2 * DAY_MS)).toBe(1);
    expect(await storage.read(file!.storageKey)).toBeNull();
    // A removed picture no longer takes the project's space.
    expect(await spaceUsed()).toBe(used - screen.bytes);
    const after = await read(fixed.number);
    expect(after.pictures.map((p) => p.kind)).toEqual(["close_up"]);
    expect(after.screen_left_out).toBe("removed");
    expect((await call("GET", `/api/files/${screen.id}`)).status).toBe(404);
    // Not fixed: kept.
    expect((await read(open.number)).pictures.map((p) => p.kind)).toEqual(["screen"]);
    // Done once: nothing more to remove.
    expect(await removeExpiredPictures(db.store, storage, Date.now() + 2 * DAY_MS)).toBe(0);
  });

  it("are kept as long as the comment when the project sets no number of days", async () => {
    const key = await projectWith({ fixed_pictures_keep_days: null });
    const fixed = await fixedWithPictures(key);
    await removeExpiredPictures(db.store, storage, Date.now() + 3650 * DAY_MS);
    expect((await read(fixed.number)).pictures.map((p) => p.kind)).toEqual(["close_up", "screen"]);
  });
});

describe("changing the limits", () => {
  it("is done in the settings, checked, and written in the record of changes", async () => {
    const key = await projectWith({});
    const before = projectSettingsOutSchema.parse(await ok(await call("GET", `/api/projects/${key}/settings`)));
    expect(before.limits).toEqual({ comments_per_day: 100, comment_max_chars: 5000, space_limit_bytes: 1024 * 1024 * 1024, fixed_pictures_keep_days: null, passes_most: null, extras_most: 5 });
    const base = { name: before.name, allowed_origins: before.allowed_origins, shared_folders: before.shared_folders };
    expect((await refusal(await call("PUT", `/api/projects/${key}/settings`, { ...base, limits: { ...before.limits, comments_per_day: 0 } }), 400)).message).toMatch(/^The settings were not changed\./);
    const limits = { ...before.limits, comments_per_day: null, fixed_pictures_keep_days: 30 };
    const after: ProjectSettingsOut = projectSettingsOutSchema.parse(await ok(await call("PUT", `/api/projects/${key}/settings`, { ...base, limits })));
    expect(after.limits).toEqual(limits);
    // Without limits, a settings change keeps them as they are.
    expect(projectSettingsOutSchema.parse(await ok(await call("PUT", `/api/projects/${key}/settings`, { ...base, name: "Renamed" }))).limits).toEqual(limits);
    const changes = (await ok(await call("GET", `/api/projects/${key}/changes`))) as { items: { what: string; note: string | null }[] };
    expect(changes.items.map((c) => c.note)).toContain("comments a day, days pictures are kept");
  });
});
