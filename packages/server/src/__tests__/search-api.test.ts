// Search (design.md 13.2, M4 step 2, D-151): Pinpoint's own word index, on every store. Words are
// found as themselves, by their stem, with a typo or two, and while the last one is still being
// typed; results are ranked by where a word was found, then newest; typed filters join in.
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { apiErrorSchema, commentFacetsSchema, commentSchema, commentSummarySchema, pageOf, type CodeLocation, type Comment, type NewComment } from "@pinpointjs/shared";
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

const PROJECT = "search";
// As a comment from a build whose manifest has not arrived yet: placed later.
const UNPLACED: CodeLocation = { source: "none", drawn_at: null, used_at: [], leading: null, fiber_found: false };
const pause = () => new Promise((resolve) => setTimeout(resolve, 15));

beforeAll(async () => {
  db = await freshStore();
  await db.store.saveProject({ key: PROJECT, name: "Search", allowedOrigins: ["http://localhost:3461"], sharedFolders: [] });
  await db.store.saveProject({ key: "other", name: "Other", allowedOrigins: [], sharedFolders: [] });
  reviewer = await db.store.savePerson("reviewer@localhost", "Local reviewer");
  grace = await db.store.savePerson("grace@example.com", "Grace Hopper");
  const agent = await db.store.savePerson("agent@localhost", "Agent");
  const nowhere = path.join(os.tmpdir(), "pinpoint-no-pictures");
  app = makeApp({ store: db.store, pictures: new DiskStorage(nowhere), secret: crypto.randomBytes(32), publicUrl: "http://localhost:3475", widgetDir: nowhere, author: reviewer, agent });

  made.title = await make("The figure is wrong", { title: "Turnover chart" });
  await pause();
  made.text = await make("Shipping costs look high beside the turnover");
  await pause();
  made.reply = await make("Colour of the button");
  await ok(await post(`/api/comments/${made.reply.number}/replies`, { text: "And the turnover total is off here" }));
  await pause();
  made.refunds = await make("Refunds are missing", { kind: "bug" }, grace);
  await pause();
  made.running = await make("Running totals do not add up");
  await pause();
  made.typo = await make("A turnovr typed wrong");
  await pause();
  made.again = await make("The turnover again");
  // In another project: never found from this one.
  await make("turnover elsewhere", {}, reviewer, "other");
});

afterAll(async () => {
  await db?.drop();
});

async function make(text: string, more: Partial<NewComment> = {}, by: PersonRecord = reviewer, project = PROJECT): Promise<Comment> {
  const data = exampleNewComment({ client_id: crypto.randomUUID(), text, plain_name: "Box", ...more });
  if (by === reviewer) return commentSchema.parse(await ok(await post(`/api/projects/${project}/comments`, data)));
  const found = await db.store.findProject(project);
  const { comment } = await db.store.createComment({ projectId: found!.id, author: { personId: by.id, keyId: null }, data, codeLocation: UNPLACED });
  return comment;
}

const post = (url: string, body: unknown, agent = false) =>
  app.request(url, { method: "POST", headers: { "Content-Type": "application/json", ...(agent ? { [ACTING_AS_HEADER]: "agent" } : {}) }, body: JSON.stringify(body) });

async function ok(response: Response): Promise<unknown> {
  expect(response.status, await response.clone().text()).toBeLessThan(300);
  return response.json();
}

const listPage = async (query: string) => pageOf(commentSummarySchema).parse(await ok(await app.request(`/api/projects/${PROJECT}/comments?${query}`)));
const found = async (line: string, more = "") => (await listPage(`q=${encodeURIComponent(line)}${more}`)).items.map((item) => item.text);
const counted = async (line: string, more = "") => commentFacetsSchema.parse(await ok(await app.request(`/api/projects/${PROJECT}/comments/counts?q=${encodeURIComponent(line)}${more}`)));
const ALL = ["The turnover again", "A turnovr typed wrong", "Running totals do not add up", "Refunds are missing", "Colour of the button", "Shipping costs look high beside the turnover", "The figure is wrong"];

describe("words found", () => {
  it("ranks the title above the text above a reply, and a word itself above a word close to it", async () => {
    // turnover: title 4x2, text 3x2 (newest first), turnovr as a close word 3, the reply 1x2.
    expect(await found("turnover ")).toEqual(["The figure is wrong", "The turnover again", "Shipping costs look high beside the turnover", "A turnovr typed wrong", "Colour of the button"]);
    // turnovr: itself in a text 3x2 is above turnover in a title, which is close to it: 4.
    expect(await found("turnovr ")).toEqual(["A turnovr typed wrong", "The figure is wrong", "The turnover again", "Shipping costs look high beside the turnover", "Colour of the button"]);
  });

  it("finds a word by its stem, with any capitals or accents, and never in another project", async () => {
    expect(await found("runs ")).toEqual(["Running totals do not add up"]);
    expect(await found("RUNNING")).toEqual(["Running totals do not add up"]);
    expect(await found("Réfund ")).toEqual(["Refunds are missing"]);
    expect(await found("elsewhere ")).toEqual([]);
  });

  it("finds the last word while it is still being typed, but not once it is finished", async () => {
    expect(await found("shi")).toEqual(["Shipping costs look high beside the turnover"]);
    expect(await found("shi ")).toEqual([]);
    expect(await found("shipping cos")).toEqual(["Shipping costs look high beside the turnover"]);
  });

  it("finds a typo of a longer word, never of a short one", async () => {
    expect(await found("shiping ")).toEqual(["Shipping costs look high beside the turnover"]);
    expect(await found("refnuds ")).toEqual(["Refunds are missing"]); // two letters swapped
    expect(await found("bottom ")).toEqual([]); // two letters off a six-letter word
    expect(await found("cot ")).toEqual([]); // cost: words of three letters are matched as they are
  });

  it("needs every word, and leaves out words that say nothing", async () => {
    expect(await found("turnover shipping ")).toEqual(["Shipping costs look high beside the turnover"]);
    expect(await found("turnover refunds ")).toEqual([]);
    expect(await found("the of and ")).toEqual(ALL);
    expect(await found("   ")).toEqual(ALL);
  });

  it("finds words of replies, of a fix's note, and of the files placed later", async () => {
    expect(await found("total ")).toEqual(["Running totals do not add up", "Colour of the button"]);
    await ok(await post(`/api/comments/${made.running!.number}/status`, { action: "claim" }, true));
    await ok(await post(`/api/comments/${made.running!.number}/fix`, { commit: "0123456789abcdef0123456789abcdef01234567", note: "Rounded the subtotal" }, true));
    expect(await found("subtotal ")).toEqual(["Running totals do not add up"]);

    const ref = await db.store.findCommentRef(made.refunds!.number);
    const place = { id: "src/components/RefundTable.tsx:4:2", file: "src/components/RefundTable.tsx", line: 4, col: 2, tag: "table", component: "RefundTable", shared: false };
    await db.store.placeComment(ref!.id, { source: "manifest", drawn_at: place, used_at: [], leading: place, fiber_found: true });
    expect(await found("refundtable ")).toEqual(["Refunds are missing"]);
    expect(await found("tsx ")).toEqual([]); // a file's ending says nothing
  });
});

describe("typed filters", () => {
  it("joins status:, kind: and a comment's number to the words", async () => {
    expect(await found("kind:bug")).toEqual(["Refunds are missing"]);
    expect(await found("kind:bug,question missing")).toEqual(["Refunds are missing"]);
    expect(await found("turnover kind:question")).toEqual([]);
    expect(await found("status:fixed")).toEqual(["Running totals do not add up"]);
    expect(await found(`#${made.typo!.number.split("-").pop()}`)).toEqual(["A turnovr typed wrong"]);
    expect(await found(made.typo!.number)).toEqual(["A turnovr typed wrong"]);
    expect(await found(`${made.typo!.number} shipping`)).toEqual([]);
  });

  it("needs both a typed filter and the same filter given beside the line", async () => {
    expect(await found("kind:bug", "&kind=bug,note")).toEqual(["Refunds are missing"]);
    expect(await found("kind:bug", "&kind=note")).toEqual([]);
    expect(await found("turnover", "&status=open")).toEqual(["The figure is wrong", "The turnover again", "Shipping costs look high beside the turnover", "A turnovr typed wrong", "Colour of the button"]);
  });

  it("finds whoever made it by any part of their name, or by:me", async () => {
    expect(await found("by:grace")).toEqual(["Refunds are missing"]);
    expect(await found("by:HOP")).toEqual(["Refunds are missing"]);
    expect(await found("by:nobody")).toEqual([]);
    expect((await found("by:me")).length).toBe(ALL.length - 1);
  });

  it("refuses a status or kind that does not exist, and a page without its slash, in plain words", async () => {
    for (const [line, says] of [["status:nope", 'no status called "nope"'], ["kind:wish", 'no kind called "wish"'], ["page:products", "starts with /"]] as const) {
      const response = await app.request(`/api/projects/${PROJECT}/comments?q=${encodeURIComponent(line)}`);
      expect(response.status).toBe(400);
      expect(apiErrorSchema.parse(await response.json()).error.message).toContain(says);
    }
  });
});

describe("pages and counts of a search", () => {
  it("pages ranked results without losing or repeating one", async () => {
    const whole = await found("turnover ");
    const seen: string[] = [];
    let next: string | null = "";
    while (next !== null) {
      const part = await listPage(`q=${encodeURIComponent("turnover ")}&limit=2${next ? `&next=${encodeURIComponent(next)}` : ""}`);
      seen.push(...part.items.map((item) => item.text));
      next = part.next;
    }
    expect(seen).toEqual(whole);
  });

  it("adds up every word's score: two good places beat one best place", async () => {
    // In a project of its own, so the other lists stay as they are. Turnover in a title (8) with
    // cost in a reply (2) is 10; both in the text is 6 + 6 = 12, and comes first.
    await db.store.saveProject({ key: "sums", name: "Sums", allowedOrigins: [], sharedFolders: [] });
    const best = await make("Odd one", { title: "Turnover" }, reviewer, "sums");
    await ok(await post(`/api/comments/${best.number}/replies`, { text: "cost" }));
    await make("Turnover cost twice over", {}, reviewer, "sums");
    const items = pageOf(commentSummarySchema).parse(await ok(await app.request(`/api/projects/sums/comments?q=${encodeURIComponent("turnover cost ")}`))).items;
    expect(items.map((item) => item.text)).toEqual(["Turnover cost twice over", "Odd one"]);
  });

  it("counts only what the search finds", async () => {
    const counts = await counted("turnover ");
    expect(counts.total).toBe(5);
    expect(counts.kind).toEqual([{ value: "change", count: 5 }]);
    expect((await counted("by:nobody")).total).toBe(0);
    // A typed kind and a given kind that cannot both hold: nothing to count, not even other kinds.
    expect(await counted("kind:bug", "&kind=note")).toEqual({ total: 0, status: [], kind: [], environment: [], group: [], author: [], claimed: [], for_me: 0 });
  });

  it("searches the saved list too, and answers a search it cannot read with the page missing", async () => {
    const shown = await app.request(`/saved/${PROJECT}?q=refunds`);
    expect(shown.status).toBe(200);
    const html = await shown.text();
    expect(html).toContain("Refunds are missing");
    expect(html).not.toContain("Colour of the button");
    expect((await app.request(`/saved/${PROJECT}?q=${encodeURIComponent("kind:wish")}`)).status).toBe(404);
  });

  it("indexes the comments made before the index was kept when the server starts", async () => {
    const before = await found("turnover ");
    await db.arrange.forgetSearchWords(PROJECT);
    expect(await found("turnover ")).toEqual([]);
    await db.store.fillSearchWords();
    expect(await found("turnover ")).toEqual(before);
    expect(await found("subtotal ")).toEqual(["Running totals do not add up"]);
    await db.store.fillSearchWords(); // nothing left to do
    expect(await found("turnover ")).toEqual(before);
  });
});
