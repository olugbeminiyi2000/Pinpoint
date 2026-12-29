// The inbox's list (design.md 13.1, M4 step 1, D-150): pages grouped and named, who made and who
// holds a comment, since when, and the counts beside each filter. Against a real database, like
// every server test, so every store must give the same answers.
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { apiErrorSchema, commentFacetsSchema, commentSchema, commentSummarySchema, pageOf, projectSettingsOutSchema, type Comment, type NewComment } from "@pinpointjs/shared";
import { exampleNewComment } from "@pinpointjs/shared/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ACTING_AS_HEADER, makeApp, type PinpointApp } from "../api/app";
import { DiskStorage } from "../pictures/disk-storage";
import type { PersonRecord } from "../store/store";
import { freshStore, type StoreUnderTest } from "./store-under-test";

let db: StoreUnderTest;
let app: PinpointApp;
let reviewer: PersonRecord;
let grace: PersonRecord;
const made: Record<string, Comment> = {};

const PROJECT = "inbox";
const pause = () => new Promise((resolve) => setTimeout(resolve, 15));

beforeAll(async () => {
  db = await freshStore();
  await db.store.saveProject({ key: PROJECT, name: "Inbox", allowedOrigins: ["http://localhost:3461"], sharedFolders: [] });
  reviewer = await db.store.savePerson("reviewer@localhost", "Local reviewer");
  grace = await db.store.savePerson("grace@example.com", "Grace Hopper");
  const agent = await db.store.savePerson("agent@localhost", "Agent");
  const nowhere = path.join(os.tmpdir(), "pinpoint-no-pictures");
  app = makeApp({ store: db.store, pictures: new DiskStorage(nowhere), secret: crypto.randomBytes(32), publicUrl: "http://localhost:3475", widgetDir: nowhere, author: reviewer, agent });

  // a and b on two products, c on an order, d on a blog post: c and d made by Grace.
  made.a = await make("a", "/products/1");
  await pause();
  made.b = await make("b", "/products/2?tab=lines", { kind: "bug" });
  await pause();
  made.c = await make("c", "/orders/ord_8f3k2l9x", { kind: "question" }, grace);
  await pause();
  made.d = await make("d", "/blog/hello", {}, grace);
  await ok(await status(made.b.number, { action: "claim" }, "agent"));
});

afterAll(async () => {
  await db?.drop();
});

const page = (pathname: string) => ({ ...exampleNewComment().page, url: `http://localhost:3461${pathname}` });

// Made through the route by the local reviewer; by someone else through the store, as a team
// server's widget would for them.
async function make(text: string, pathname: string, more: Partial<NewComment> = {}, by: PersonRecord = reviewer, project = PROJECT): Promise<Comment> {
  const data = exampleNewComment({ client_id: crypto.randomUUID(), text, page: page(pathname), ...more });
  if (by === reviewer) {
    const response = await app.request(`/api/projects/${project}/comments`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    return commentSchema.parse(await response.json());
  }
  const found = await db.store.findProject(project);
  const { comment } = await db.store.createComment({ projectId: found!.id, author: { personId: by.id, keyId: null }, data, codeLocation: made.a!.code_location });
  return comment;
}

async function ok(response: Response): Promise<unknown> {
  expect(response.status, await response.clone().text()).toBeLessThan(300);
  return response.json();
}

const status = (number: string, body: unknown, as: "agent" | "author" = "author") =>
  app.request(`/api/comments/${number}/status`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(as === "agent" ? { [ACTING_AS_HEADER]: "agent" } : {}) },
    body: JSON.stringify(body),
  });

const list = async (query = "") => pageOf(commentSummarySchema).parse(await ok(await app.request(`/api/projects/${PROJECT}/comments?${query}`))).items;
const texts = async (query = "") => (await list(query)).map((item) => item.text);
const counts = async (query = "") => commentFacetsSchema.parse(await ok(await app.request(`/api/projects/${PROJECT}/comments/counts?${query}`)));
const groups = async (query = "") => (await counts(query)).group.map((g) => `${g.value} ${g.count}`);

describe("pages grouped (D-077, D-150)", () => {
  it("gives each comment its page's group, the values folded", async () => {
    const items = await list();
    expect(items.map((item) => [item.text, item.page_group])).toEqual([
      ["d", "/blog/hello"],
      ["c", "/orders/*"],
      ["b", "/products/*"],
      ["a", "/products/*"],
    ]);
  });

  it("lists a group's comments, and counts each group, most first", async () => {
    expect(await texts(`group=${encodeURIComponent("/products/*")}`)).toEqual(["b", "a"]);
    expect(await texts("group=/products")).toEqual([]); // a group is matched whole
    expect(await groups()).toEqual(["/products/* 2", "/blog/hello 1", "/orders/* 1"]);
  });

  it("groups again by the project's page names, joins two patterns under one name, and takes the names away again", async () => {
    const settings = projectSettingsOutSchema.parse(await ok(await app.request(`/api/projects/${PROJECT}/settings`)));
    expect(settings.page_names).toEqual([]);
    const put = (pageNames: unknown) =>
      app.request(`/api/projects/${PROJECT}/settings`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: settings.name, allowed_origins: settings.allowed_origins, shared_folders: settings.shared_folders, page_names: pageNames }),
      });
    const names = [
      { pattern: "/blog/*", name: "Reading" },
      { pattern: "/orders/*", name: "Reading" },
    ];
    const saved = projectSettingsOutSchema.parse(await ok(await put(names)));
    expect(saved.page_names).toEqual(names);
    expect(await groups()).toEqual(["/products/* 2", "Reading 2"]);
    expect(await texts("group=Reading")).toEqual(["d", "c"]);
    // A comment made now gets the name at once.
    const e = await make("e", "/blog/second-post");
    expect((await list()).find((item) => item.number === e.number)?.page_group).toBe("Reading");
    expect(await groups()).toEqual(["Reading 3", "/products/* 2"]);

    // Refused names change nothing.
    const refused = await put([{ pattern: "blog", name: "No slash" }]);
    expect(refused.status).toBe(400);
    expect(apiErrorSchema.parse(await refused.json()).error.message).toContain("a page starts with /");
    expect(await groups()).toEqual(["Reading 3", "/products/* 2"]);

    // Left out, they stay; emptied, the comments go back to their own pages.
    const kept = await app.request(`/api/projects/${PROJECT}/settings`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: settings.name, allowed_origins: settings.allowed_origins, shared_folders: settings.shared_folders }),
    });
    expect(projectSettingsOutSchema.parse(await ok(kept)).page_names).toEqual(names);
    await ok(await put([]));
    expect(await groups()).toEqual(["/products/* 2", "/blog/hello 1", "/blog/second-post 1", "/orders/* 1"]);
    await ok(await status(e.number, { action: "wont_do", text: "Made only for this test." }));
  });

  it("gives comments made before groups were kept their groups when the server starts", async () => {
    await db.arrange.forgetPageGroups(PROJECT);
    expect((await list()).every((item) => item.page_group === "")).toBe(true);
    await db.store.fillPageGroups();
    expect(await groups("status=open,in_progress")).toEqual(["/products/* 2", "/blog/hello 1", "/orders/* 1"]);
    await db.store.fillPageGroups(); // nothing left to do: no change
    expect(await groups("status=open,in_progress")).toEqual(["/products/* 2", "/blog/hello 1", "/orders/* 1"]);
  });
});

describe("who made it, who holds it, and since when", () => {
  it("lists one person's comments, or several people's, by their ids in the counts", async () => {
    const { author } = await counts("status=open,in_progress");
    expect(author).toEqual([
      { id: grace.id, name: "Grace Hopper", count: 2 },
      { id: reviewer.id, name: "Local reviewer", count: 2 },
    ]);
    expect(await texts(`author=${grace.id}`)).toEqual(["d", "c"]);
    expect(await texts(`author=${grace.id},${reviewer.id}&status=open,in_progress`)).toEqual(["d", "c", "b", "a"]);
    expect(await texts(`author=${crypto.randomUUID()}`)).toEqual([]);
  });

  it("shows who is working on it and since when, only while it is being worked on", async () => {
    const items = await list();
    const b = items.find((item) => item.text === "b")!;
    expect(b.claimed_by).toEqual({ name: "Agent" });
    expect(Date.parse(b.claimed_at!)).toBeGreaterThanOrEqual(Date.parse(made.b!.created_at));
    expect(items.find((item) => item.text === "a")!.claimed_by).toBeNull();
    expect(items.find((item) => item.text === "a")!.claimed_at).toBeNull();
  });

  it("says no one is working on it once the one who held it has fixed it", async () => {
    await db.store.saveProject({ key: "held", name: "Held", allowedOrigins: [], sharedFolders: [] });
    const done = await make("done", "/x", {}, reviewer, "held");
    await ok(await status(done.number, { action: "claim" }, "agent"));
    await ok(
      await app.request(`/api/comments/${done.number}/fix`, {
        method: "POST",
        headers: { "Content-Type": "application/json", [ACTING_AS_HEADER]: "agent" },
        body: JSON.stringify({ commit: "0123456789abcdef0123456789abcdef01234567", note: "Fixed." }),
      }),
    );
    const [line] = pageOf(commentSummarySchema).parse(await ok(await app.request("/api/projects/held/comments"))).items;
    expect(line?.status).toBe("fixed");
    expect(line?.claimed_by).toBeNull();
    expect(line?.claimed_at).toBeNull();
  });

  it("lists what someone holds, by their id in the counts", async () => {
    const { claimed } = await counts();
    expect(claimed).toHaveLength(1);
    expect(claimed[0]).toMatchObject({ name: "Agent", count: 1 });
    expect(await texts(`claimed=${claimed[0]!.id}`)).toEqual(["b"]);
  });

  it("lists what was made from a time, and before a time, never counting that one twice", async () => {
    expect(await texts(`since=${encodeURIComponent(made.c!.created_at)}&status=open,in_progress`)).toEqual(["d", "c"]);
    expect(await texts(`until=${encodeURIComponent(made.c!.created_at)}`)).toEqual(["b", "a"]);
    expect(await texts(`since=${encodeURIComponent(made.b!.created_at)}&until=${encodeURIComponent(made.d!.created_at)}`)).toEqual(["c", "b"]);
    // A time with its offset is read as the same moment.
    const local = new Date(Date.parse(made.c!.created_at)).toISOString().replace("Z", "+00:00");
    expect(await texts(`since=${encodeURIComponent(local)}&status=open,in_progress`)).toEqual(["d", "c"]);
  });
});

describe("the counts beside each filter", () => {
  it("count each choice with every other filter applied but its own", async () => {
    const all = await counts("status=open,in_progress");
    expect(all.total).toBe(4);
    // Every status is offered with its count, the one left out of the filter too (e, won't do).
    expect(all.status).toEqual([
      { value: "open", count: 3 },
      { value: "in_progress", count: 1 },
      { value: "wont_do", count: 1 },
    ]);
    const open = await counts("status=open");
    expect(open.total).toBe(3);
    // The status counts leave the status filter out, so picking another status says what it gives.
    expect(open.status.find((s) => s.value === "in_progress")?.count).toBe(1);
    expect(open.kind).toEqual([
      { value: "change", count: 2 },
      { value: "question", count: 1 },
    ]);
    const products = await counts(`group=${encodeURIComponent("/products/*")}`);
    expect(products.author).toEqual([{ id: reviewer.id, name: "Local reviewer", count: 2 }]);
    expect(products.group.length).toBeGreaterThan(1); // every group still offered
    expect(products.environment).toEqual([{ value: "local", count: 2 }]);
  });

  it("leave out their own part, for every part", async () => {
    const demo = await make("on demo", "/products/9", { environment: "demo" });
    await ok(await status(demo.number, { action: "claim" })); // a second person holding something
    const agent = (await counts()).claimed[0]!.id;
    const narrowed = {
      kind: "kind=bug",
      author: `author=${grace.id}`,
      claimed: `claimed=${agent}`,
      group: `group=${encodeURIComponent("/orders/*")}`,
      environment: "environment=demo",
    } as const;
    for (const [part, query] of Object.entries(narrowed)) {
      const offered = (await counts(query))[part as keyof typeof narrowed];
      expect(offered.length, part).toBeGreaterThan(1);
    }
  });

  it("agree with the list for every filter together", async () => {
    const query = `kind=change,bug&author=${reviewer.id}&status=open,in_progress`;
    expect((await counts(query)).total).toBe((await list(query)).length);
  });

  it("are empty for a project with no comments, and a list of nothing", async () => {
    await db.store.saveProject({ key: "empty", name: "Empty", allowedOrigins: [], sharedFolders: [] });
    const none = commentFacetsSchema.parse(await ok(await app.request("/api/projects/empty/comments/counts")));
    expect(none).toEqual({ total: 0, status: [], kind: [], environment: [], group: [], author: [], claimed: [], for_me: 0 });
    expect((await counts("environment=production")).total).toBe(0);
  });
});

describe("filters it cannot read", () => {
  it("are refused, saying what is wrong", async () => {
    for (const query of ["since=yesterday", "author=not%20an%20id", `since=${encodeURIComponent(made.d!.created_at)}&until=${encodeURIComponent(made.a!.created_at)}`]) {
      for (const route of ["comments", "comments/counts"]) {
        const response = await app.request(`/api/projects/${PROJECT}/${route}?${query}`);
        expect(response.status, query).toBe(400);
        expect(apiErrorSchema.parse(await response.json()).error.code).toBe("invalid");
      }
    }
  });

  it("the counts of a project that does not exist are not found", async () => {
    expect((await app.request("/api/projects/nowhere/comments/counts")).status).toBe(404);
  });
});
