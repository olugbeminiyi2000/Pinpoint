import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { apiErrorSchema, commentSchema, commentSummarySchema, fileTicketSchema, pageOf, uploadTicketSchema, type Comment } from "@pinpointjs/shared";
import { exampleNewComment } from "@pinpointjs/shared/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { makeApp, type PinpointApp } from "../api/app";
import { freshPictures, type PicturesUnderTest } from "./pictures-under-test";
import { SAMPLE_PROJECT, seedProjects } from "../seed/seed-projects";
import { freshStore, type StoreUnderTest } from "./store-under-test";

const ORIGIN = "http://localhost:3461";
let db: StoreUnderTest;
let app: PinpointApp;
let pictureDir: string;
let pics: PicturesUnderTest;

beforeAll(async () => {
  db = await freshStore();
  await seedProjects(db.store);
  const author = await db.store.savePerson("reviewer@localhost", "Local reviewer");
  pictureDir = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-pictures-"));
  pics = await freshPictures();
  app = makeApp({
    store: db.store,
    pictures: pics.storage,
    secret: crypto.randomBytes(32),
    publicUrl: "http://localhost:3475",
    widgetDir: path.join(pictureDir, "no-widget"),
    author,
    agent: await db.store.savePerson("agent@localhost", "Agent"),
  });
});

afterAll(async () => {
  await pics?.drop();
  await db?.drop();
  if (pictureDir) fs.rmSync(pictureDir, { recursive: true, force: true });
});

const send = (pathname: string, body: unknown, method = "POST") =>
  app.request(pathname, { method, headers: { "Content-Type": "application/json", Origin: ORIGIN }, body: JSON.stringify(body) });
const newComment = (overrides = {}) => exampleNewComment({ client_id: crypto.randomUUID(), ...overrides });

describe("making a comment", () => {
  it("numbers it, keeps everything sent, and turns readable ids into places", async () => {
    const response = await send("/api/projects/sample/comments", newComment());
    expect(response.status).toBe(201);
    const comment = commentSchema.parse(await response.json());
    expect(comment.number).toMatch(/^SAMPLE-\d+$/);
    expect(comment).toMatchObject({ project: "sample", kind: "change", status: "open", author: { name: "Local reviewer" }, environment: "local" });
    expect(comment.requests).toHaveLength(1);
    expect(comment.code_location.source).toBe("readable");
    expect(comment.code_location.drawn_at).toMatchObject({ file: "src/components/figure-card.tsx", line: 14, tag: "p", shared: true });
    expect(comment.code_location.leading?.file).toBe("src/dashboard/components/sales-figures.tsx");
    // Made now, as the database's clock tells it: the same moment whatever its time zone.
    expect(Math.abs(Date.parse(comment.created_at) - Date.now())).toBeLessThan(60_000);
  });

  it("keeps a stamped build's ids, with places not known yet", async () => {
    const data = newComment();
    data.anchor = { ...data.anchor, pp_id: "k3x9m2pq7", usage_chain: ["k3x9m2pqa"] };
    const comment = commentSchema.parse(await (await send("/api/projects/sample/comments", data)).json());
    expect(comment.code_location).toEqual({ source: "none", drawn_at: null, used_at: [], leading: null, fiber_found: true });
    expect(comment.anchor.pp_id).toBe("k3x9m2pq7");
  });

  it("gives a retry the comment it already made, not a second one", async () => {
    const data = newComment();
    const first = commentSchema.parse(await (await send("/api/projects/sample/comments", data)).json());
    const again = await send("/api/projects/sample/comments", data);
    expect(again.status).toBe(200);
    expect(commentSchema.parse(await again.json()).number).toBe(first.number);
  });

  it("never gives two comments the same number, even sent at the same moment", async () => {
    const responses = await Promise.all(Array.from({ length: 24 }, () => send("/api/projects/sample/comments", newComment())));
    expect(responses.every((r) => r.status === 201)).toBe(true);
    const numbers = await Promise.all(responses.map(async (r) => commentSchema.parse(await r.json()).number));
    expect(new Set(numbers).size).toBe(24);
  });

  it("gives the same comment to retries sent at the same moment", async () => {
    const data = newComment();
    const responses = await Promise.all(Array.from({ length: 8 }, () => send("/api/projects/sample/comments", data)));
    const numbers = await Promise.all(responses.map(async (r) => commentSchema.parse(await r.json()).number));
    expect(new Set(numbers).size).toBe(1);
    expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
  });

  it("refuses a comment that does not match the shared shape, saying what is wrong", async () => {
    const response = await send("/api/projects/sample/comments", newComment({ text: "  " }));
    expect(response.status).toBe(400);
    const body = apiErrorSchema.parse(await response.json());
    expect(body.error.message).toContain("text: write what should change");
  });

  it("refuses text longer than the project takes", async () => {
    const response = await send("/api/projects/sample/comments", newComment({ text: "x".repeat(5001) }));
    expect(response.status).toBe(400);
    expect(apiErrorSchema.parse(await response.json()).error.code).toBe("too_long");
  });

  it("refuses a project that does not exist", async () => {
    expect((await send("/api/projects/nothing/comments", newComment())).status).toBe(404);
  });
});

describe("reading comments", () => {
  it("opens one by its number", async () => {
    const made = commentSchema.parse(await (await send("/api/projects/sample/comments", newComment({ text: "Open me" }))).json());
    const response = await app.request(`/api/comments/${made.number}`);
    expect(response.status).toBe(200);
    expect(commentSchema.parse(await response.json()).text).toBe("Open me");
    expect((await app.request("/api/comments/SAMPLE-999999")).status).toBe(404);
    expect((await app.request("/api/comments/not-a-number")).status).toBe(404);
  });

  it("pages newest first by cursor, without skipping or repeating when new comments arrive", async () => {
    const page = pageOf(commentSummarySchema);
    const first = page.parse(await (await app.request("/api/projects/sample/comments?limit=5")).json());
    expect(first.items).toHaveLength(5);
    expect(first.next).not.toBeNull();
    // A comment made between two pages lands on top, not in the next page.
    await send("/api/projects/sample/comments", newComment());
    const seen = first.items.map((item) => item.number);
    let next = first.next;
    while (next) {
      const more = page.parse(await (await app.request(`/api/projects/sample/comments?limit=5&next=${next}`)).json());
      seen.push(...more.items.map((item) => item.number));
      next = more.next;
    }
    const numbers = seen.map((n) => Number(n.split("-")[1]));
    expect(new Set(numbers).size).toBe(numbers.length);
    expect([...numbers].sort((a, b) => b - a)).toEqual(numbers);
    expect(Math.min(...numbers)).toBe(1);
  });

  it("finds none for an empty list of statuses or kinds, in the store itself", async () => {
    expect((await db.store.listComments("sample", { limit: 5 })).items.length).toBeGreaterThan(0);
    expect((await db.store.listComments("sample", { limit: 5, status: [] })).items).toEqual([]);
    expect((await db.store.listComments("sample", { limit: 5, kind: [] })).items).toEqual([]);
  });

  it("refuses a page marker it did not give out, and a page size over 100", async () => {
    expect((await app.request("/api/projects/sample/comments?next=zzz")).status).toBe(400);
    expect((await app.request("/api/projects/sample/comments?limit=101")).status).toBe(400);
  });
});

describe("pictures", () => {
  // The smallest valid-looking WebP: the 12-byte header, then filler.
  const webp = (size: number) => {
    const bytes = new Uint8Array(size);
    bytes.set(new TextEncoder().encode("RIFF"), 0);
    bytes.set(new TextEncoder().encode("WEBP"), 8);
    return bytes;
  };
  let comment: Comment;

  beforeAll(async () => {
    comment = commentSchema.parse(await (await send("/api/projects/sample/comments", newComment())).json());
  });

  const ask = (overrides = {}) =>
    send("/api/uploads", { comment: comment.number, kind: "close_up", width: 200, height: 80, bytes: 64, mixed: false, content_type: "image/webp", ...overrides });
  const put = (url: string, bytes: Uint8Array) =>
    app.request(new URL(url).pathname, { method: "PUT", headers: { "Content-Type": "image/webp", Origin: ORIGIN }, body: bytes });

  it("takes a picture through a short-lived address, and shows it through another", async () => {
    const ticket = uploadTicketSchema.parse(await (await ask()).json());
    const stored = await put(ticket.upload_url, webp(64));
    expect(stored.status).toBe(201);
    const opened = commentSchema.parse(await (await app.request(`/api/comments/${comment.number}`)).json());
    expect(opened.pictures).toEqual([expect.objectContaining({ kind: "close_up", width: 200, height: 80, bytes: 64, mixed: false })]);
    const view = fileTicketSchema.parse(await (await app.request(`/api/files/${opened.pictures[0]!.id}`)).json());
    const image = await app.request(new URL(view.url).pathname);
    expect(image.status).toBe(200);
    expect(image.headers.get("content-type")).toBe("image/webp");
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(webp(64));
  });

  it("keeps the first picture of a kind when one is sent twice", async () => {
    const again = uploadTicketSchema.parse(await (await ask()).json());
    const response = await put(again.upload_url, webp(64));
    expect(response.status).toBe(200);
    const opened = commentSchema.parse(await (await app.request(`/api/comments/${comment.number}`)).json());
    expect(opened.pictures.filter((p) => p.kind === "close_up")).toHaveLength(1);
  });

  it("refuses bytes that are not WebP, or not the size announced", async () => {
    const ticket = uploadTicketSchema.parse(await (await ask({ kind: "screen" })).json());
    const notWebp = new Uint8Array(64);
    expect((await put(ticket.upload_url, notWebp)).status).toBe(400);
    expect((await put(ticket.upload_url, webp(63))).status).toBe(400);
  });

  it("refuses an upload address that was changed", async () => {
    const ticket = uploadTicketSchema.parse(await (await ask({ kind: "screen" })).json());
    const url = new URL(ticket.upload_url);
    const [body, signature] = url.pathname.split("/").pop()!.split(".");
    const data = JSON.parse(Buffer.from(body!, "base64url").toString());
    const forged = Buffer.from(JSON.stringify({ ...data, bytes: 128 })).toString("base64url");
    expect((await put(`${url.origin}/api/uploads/${forged}.${signature}`, webp(128))).status).toBe(403);
  });

  it("keeps a picture's possibly-mixed mark, and asks for it on every picture (D-063)", async () => {
    const other = commentSchema.parse(await (await send("/api/projects/sample/comments", newComment())).json());
    const ticket = uploadTicketSchema.parse(await (await ask({ comment: other.number, kind: "screen", mixed: true })).json());
    expect((await put(ticket.upload_url, webp(64))).status).toBe(201);
    const opened = commentSchema.parse(await (await app.request(`/api/comments/${other.number}`)).json());
    expect(opened.pictures).toEqual([expect.objectContaining({ kind: "screen", mixed: true })]);
    expect((await ask({ mixed: undefined })).status).toBe(400);
  });

  it("refuses a picture for a comment that does not exist", async () => {
    expect((await ask({ comment: "SAMPLE-999999" })).status).toBe(404);
  });
});

describe("who may call it", () => {
  it("answers a page of an allowed site, and not another site", async () => {
    const allowed = await app.request("/api/projects/sample", { headers: { Origin: ORIGIN } });
    expect(allowed.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    const other = await app.request("/api/projects/sample", { headers: { Origin: "https://elsewhere.example" } });
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("tells the widget the project's settings", async () => {
    const response = await app.request("/api/projects/sample");
    expect(await response.json()).toEqual({
      key: "sample",
      name: SAMPLE_PROJECT.name,
      comment_max_chars: 5000,
      comments_left_today: expect.any(Number), // counted down per person a day (limits-api.test.ts)
      shared_folders: SAMPLE_PROJECT.sharedFolders,
    });
  });
});
