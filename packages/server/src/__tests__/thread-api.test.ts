// Working on a comment through the API (design.md 9.2, 12.2, D-079): replies, claiming, fixing,
// answering, won't do, and the list filters agents use. Against a real database, like every
// server test.
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { PERMISSIONS, apiErrorSchema, commentSchema, commentSummarySchema, pageOf, projectCardsSchema, type Comment, type NewComment } from "@pinpointjs/shared";
import { exampleAnchor, exampleNewComment } from "@pinpointjs/shared/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ACTING_AS_HEADER, makeApp, type PinpointApp } from "../api/app";
import { DiskStorage } from "../pictures/disk-storage";
import { seedProjects } from "../seed/seed-projects";
import { freshStore, type StoreUnderTest } from "./store-under-test";

let db: StoreUnderTest;
let app: PinpointApp;

beforeAll(async () => {
  db = await freshStore();
  await seedProjects(db.store);
  await db.store.saveProject({ key: "filters", name: "Filters", allowedOrigins: [], sharedFolders: [] });
  await db.store.saveProject({ key: "mine", name: "Mine", allowedOrigins: [], sharedFolders: [] });
  const author = await db.store.savePerson("reviewer@localhost", "Local reviewer");
  const agent = await db.store.savePerson("agent@localhost", "Agent");
  const nowhere = path.join(os.tmpdir(), "pinpoint-no-pictures");
  app = makeApp({ store: db.store, pictures: new DiskStorage(nowhere), secret: crypto.randomBytes(32), publicUrl: "http://localhost:3475", widgetDir: nowhere, author, agent });
});

afterAll(async () => {
  await db?.drop();
});

const COMMIT = "0123456789abcdef0123456789abcdef01234567";
type As = "agent" | "author";

const post = (pathname: string, body: unknown, as: As = "agent") =>
  app.request(pathname, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(as === "agent" ? { [ACTING_AS_HEADER]: "agent" } : {}) },
    body: JSON.stringify(body),
  });

async function make(overrides: Partial<NewComment> = {}, project = "sample"): Promise<Comment> {
  const response = await post(`/api/projects/${project}/comments`, exampleNewComment({ client_id: crypto.randomUUID(), ...overrides }), "author");
  return commentSchema.parse(await response.json());
}

async function ok(response: Response): Promise<Comment> {
  expect(response.status, await response.clone().text()).toBeLessThan(300);
  return commentSchema.parse(await response.json());
}

async function refused(response: Response, status: number, code: string): Promise<string> {
  expect(response.status).toBe(status);
  const { error } = apiErrorSchema.parse(await response.json());
  expect(error.code).toBe(code);
  return error.message;
}

const status = (number: string, body: unknown, as: As = "agent") => post(`/api/comments/${number}/status`, body, as);

describe("a new comment", () => {
  // Local mode's one person may mark fixes, so their comment is cleared for agents as it is made (D-220).
  it("has a thread that starts with its making, cleared for agents by its author, and no one working on it", async () => {
    const comment = await make();
    expect(comment.claimed_by).toBeNull();
    expect(comment.fix_commit).toBeNull();
    expect(comment.thread).toEqual([
      expect.objectContaining({ type: "created", by: { name: "Local reviewer" }, to_status: "open" }),
      expect.objectContaining({ type: "cleared", by: { name: "Local reviewer" } }),
    ]);
  });
});

describe("replies", () => {
  it("are added to the thread by whoever sent them, and leave the status as it was", async () => {
    const comment = await make();
    await ok(await post(`/api/comments/${comment.number}/replies`, { text: "Which month should it compare with?" }));
    const after = await ok(await post(`/api/comments/${comment.number}/replies`, { text: "Last month." }, "author"));
    expect(after.status).toBe("open");
    expect(after.thread.map((e) => [e.type, e.by?.name, e.text])).toEqual([
      ["created", "Local reviewer", null],
      ["cleared", "Local reviewer", null],
      ["reply", "Agent", "Which month should it compare with?"],
      ["reply", "Local reviewer", "Last month."],
    ]);
  });

  // Each reply takes the next place in the thread (D-129): sent together, none may take another's.
  it("sent at the same moment are all kept, each in a place of its own", async () => {
    const comment = await make();
    await db.arrange.warmUp(8);
    const texts = Array.from({ length: 8 }, (_, i) => `Reply ${i + 1}`);
    const answers = await Promise.all(texts.map((text) => post(`/api/comments/${comment.number}/replies`, { text })));
    expect(answers.map((a) => a.status)).toEqual(texts.map(() => 201));
    const thread = (await ok(await app.request(`/api/comments/${comment.number}`))).thread;
    expect(thread.slice(0, 2).map((e) => e.type)).toEqual(["created", "cleared"]);
    expect(thread.slice(2).map((e) => e.text).sort()).toEqual([...texts].sort());
  });

  it("need words", async () => {
    const comment = await make();
    expect(await refused(await post(`/api/comments/${comment.number}/replies`, { text: "  " }), 400, "invalid")).toMatch(/write the reply/);
  });

  it("go to a comment that exists", async () => {
    await refused(await post("/api/comments/SAMPLE-99999/replies", { text: "Hello" }), 404, "not_found");
  });
});

describe("claiming and letting go", () => {
  it("claiming marks it as being worked on, by whoever claimed it", async () => {
    const comment = await make();
    const claimed = await ok(await status(comment.number, { action: "claim" }));
    expect(claimed.status).toBe("in_progress");
    expect(claimed.claimed_by).toEqual({ name: "Agent" });
    expect(claimed.thread.at(-1)).toMatchObject({ type: "claimed", by: { name: "Agent" }, from_status: "open", to_status: "in_progress" });
  });

  it("a claimed comment cannot be claimed again, and says why", async () => {
    const comment = await make();
    await ok(await status(comment.number, { action: "claim" }));
    const why = await refused(await status(comment.number, { action: "claim" }, "author"), 409, "wrong_status");
    expect(why).toBe(`${comment.number} is being worked on, so it cannot be claimed.`);
  });

  it("two claims at the same moment: exactly one wins", async () => {
    const comment = await make();
    const answers = await Promise.all([status(comment.number, { action: "claim" }), status(comment.number, { action: "claim" }, "author"), status(comment.number, { action: "claim" })]);
    expect(answers.map((a) => a.status).sort()).toEqual([200, 409, 409]);
    const opened = commentSchema.parse(await (await app.request(`/api/comments/${comment.number}`)).json());
    expect(opened.thread.filter((e) => e.type === "claimed")).toHaveLength(1);
  });

  // The overlap forced: the comment's row is held by another transaction, both claims arrive and
  // wait for it, then it is let go at once. Each claim must see what the other left.
  it("two claims that both arrive while the comment is busy: still exactly one wins", async () => {
    const comment = await make();
    const n = Number(comment.number.slice(comment.number.lastIndexOf("-") + 1));
    const busy = await db.arrange.holdComment("sample", n);
    let released = false;
    try {
      const claims = [status(comment.number, { action: "claim" }), status(comment.number, { action: "claim" }, "author")];
      // Both claims are waiting on the comment before it is let go.
      await busy.waiting(2);
      await busy.release();
      released = true;
      const answers = await Promise.all(claims);
      expect(answers.map((a) => a.status).sort()).toEqual([200, 409]);
      const opened = commentSchema.parse(await (await app.request(`/api/comments/${comment.number}`)).json());
      expect(opened.thread.filter((e) => e.type === "claimed")).toHaveLength(1);
    } finally {
      if (!released) await busy.release();
    }
  });

  it("only whoever claimed it can let it go; then it is open again with no one on it", async () => {
    const comment = await make();
    await ok(await status(comment.number, { action: "claim" }, "author"));
    // The agent may let go only of its own claims.
    expect(await refused(await status(comment.number, { action: "unclaim" }), 403, "forbidden")).toBe(`Only whoever claimed ${comment.number} can let it go.`);
    const let_go = await ok(await status(comment.number, { action: "unclaim" }, "author"));
    expect(let_go.status).toBe("open");
    expect(let_go.claimed_by).toBeNull();
    expect(let_go.thread.at(-1)).toMatchObject({ type: "status", from_status: "in_progress", to_status: "open" });
  });

  it("someone who may let go of any claim lets go of a forgotten one (D-086): the local person holds everything", async () => {
    const comment = await make();
    await ok(await status(comment.number, { action: "claim" }));
    const let_go = await ok(await status(comment.number, { action: "unclaim" }, "author"));
    expect(let_go).toMatchObject({ status: "open", claimed_by: null });
  });
});

describe("fixing", () => {
  it("needs the comment claimed first", async () => {
    const comment = await make();
    const why = await refused(await post(`/api/comments/${comment.number}/fix`, { commit: COMMIT, note: "Done" }), 409, "wrong_status");
    expect(why).toBe(`${comment.number} is open, so it cannot be marked fixed. Claim it first.`);
  });

  it("links the commit and keeps the note in the thread", async () => {
    const comment = await make();
    await ok(await status(comment.number, { action: "claim" }));
    const fixed = await ok(await post(`/api/comments/${comment.number}/fix`, { commit: COMMIT, note: "Revenue now shows after refunds." }));
    expect(fixed).toMatchObject({ status: "fixed", fix_commit: COMMIT, claimed_by: { name: "Agent" } });
    expect(fixed.thread.at(-1)).toMatchObject({ type: "fix_linked", text: "Revenue now shows after refunds.", commit: COMMIT, from_status: "in_progress", to_status: "fixed" });
    const why = await refused(await status(comment.number, { action: "claim" }), 409, "wrong_status");
    expect(why).toBe(`${comment.number} is fixed, so it cannot be claimed.`);
  });

  it("takes a whole commit id and a note", async () => {
    const comment = await make();
    await ok(await status(comment.number, { action: "claim" }));
    expect(await refused(await post(`/api/comments/${comment.number}/fix`, { commit: "0123abc", note: "Done" }), 400, "invalid")).toMatch(/40 hex/);
    expect(await refused(await post(`/api/comments/${comment.number}/fix`, { commit: COMMIT, note: "" }), 400, "invalid")).toMatch(/write what was changed/);
  });
});

describe("answering and won't do", () => {
  it("only a question can be answered", async () => {
    const comment = await make();
    expect(await refused(await status(comment.number, { action: "answer", text: "Yes" }, "author"), 400, "wrong_kind")).toBe(`${comment.number} is not a question, so it cannot be answered. Reply to it instead.`);
  });

  it("a question is answered, with the answer in the thread", async () => {
    const question = await make({ kind: "question", text: "Does this include refunds?" });
    const answered = await ok(await status(question.number, { action: "answer", text: "No, refunds are taken off later." }, "author"));
    expect(answered.status).toBe("answered");
    expect(answered.thread.at(-1)).toMatchObject({ type: "status", text: "No, refunds are taken off later.", to_status: "answered" });
  });

  it("won't do needs a reason, and keeps it in the thread", async () => {
    const comment = await make();
    expect(await refused(await status(comment.number, { action: "wont_do" }), 400, "invalid")).toMatch(/text/);
    const declined = await ok(await status(comment.number, { action: "wont_do", text: "The figure comes from the bank as it is." }, "author"));
    expect(declined.status).toBe("wont_do");
    expect(declined.thread.at(-1)).toMatchObject({ by: { name: "Local reviewer" }, text: "The figure comes from the bank as it is.", to_status: "wont_do" });
  });

  it("an unknown change is refused", async () => {
    const comment = await make();
    await refused(await status(comment.number, { action: "close" }), 400, "invalid");
  });
});

describe("accepting and reopening (12.1, D-153)", () => {
  const fixedOne = async () => {
    const comment = await make();
    await ok(await status(comment.number, { action: "claim" }, "author"));
    return ok(await post(`/api/comments/${comment.number}/fix`, { commit: COMMIT, note: "Done." }, "author"));
  };

  it("accepts a fix once it is fixed, as a comment made on a computer never goes live, and closes it", async () => {
    const fixed = await fixedOne();
    const accepted = await ok(await status(fixed.number, { action: "accept" }, "author"));
    expect(accepted.status).toBe("accepted");
    expect(accepted.thread.at(-1)).toMatchObject({ type: "status", by: { name: "Local reviewer" }, from_status: "fixed", to_status: "accepted", text: null });
    expect(await refused(await status(fixed.number, { action: "accept" }, "author"), 409, "wrong_status")).toBe(`${fixed.number} is accepted and closed, so it cannot be accepted.`);
  });

  it("accepts an answer, and never something still open", async () => {
    const question = await make({ kind: "question" });
    expect(await refused(await status(question.number, { action: "accept" }, "author"), 409, "wrong_status")).toBe(`${question.number} is open, so it cannot be accepted.`);
    await ok(await status(question.number, { action: "answer", text: "Yes." }, "author"));
    expect((await ok(await status(question.number, { action: "accept" }, "author"))).status).toBe("accepted");
  });

  it("reopens a fix that is not right, saying what is still wrong, and it can be claimed again", async () => {
    const fixed = await fixedOne();
    expect(await refused(await status(fixed.number, { action: "reopen" }, "author"), 400, "invalid")).toMatch(/text/);
    const reopened = await ok(await status(fixed.number, { action: "reopen", text: "Still shows the old total." }, "author"));
    expect(reopened.status).toBe("reopened");
    expect(reopened.thread.at(-1)).toMatchObject({ type: "status", text: "Still shows the old total.", from_status: "fixed", to_status: "reopened" });
    expect((await ok(await status(fixed.number, { action: "claim" }, "author"))).status).toBe("in_progress");
  });

  it("reopens a won't do the asker does not agree with, but not an open comment", async () => {
    const comment = await make();
    expect(await refused(await status(comment.number, { action: "reopen", text: "Why?" }, "author"), 409, "wrong_status")).toBe(`${comment.number} is open, so it cannot be reopened.`);
    await ok(await status(comment.number, { action: "wont_do", text: "Out of scope." }, "author"));
    expect((await ok(await status(comment.number, { action: "reopen", text: "It is needed for the launch." }, "author"))).status).toBe("reopened");
  });

  it("the default agent neither accepts nor reopens; nothing is changed", async () => {
    const fixed = await fixedOne();
    expect(await refused(await status(fixed.number, { action: "accept" }), 403, "not_allowed")).toBe("An agent may not accept fixes or reopen comments.");
    expect(await refused(await status(fixed.number, { action: "reopen", text: "No." }), 403, "not_allowed")).toBe("An agent may not accept fixes or reopen comments.");
    expect(commentSchema.parse(await (await app.request(`/api/comments/${fixed.number}`)).json()).status).toBe("fixed");
  });
});

describe("what an agent may do (D-086)", () => {
  it("the default agent replies, claims, lets go and marks fixed", async () => {
    const comment = await make();
    await ok(await post(`/api/comments/${comment.number}/replies`, { text: "Looking at it." }));
    await ok(await status(comment.number, { action: "claim" }));
    await ok(await status(comment.number, { action: "unclaim" }));
    await ok(await status(comment.number, { action: "claim" }));
    const fixed = await ok(await post(`/api/comments/${comment.number}/fix`, { commit: COMMIT, note: "Done." }));
    expect(fixed.status).toBe("fixed");
  });

  it("but does not answer a question: that closes it, so a person decides; nothing is changed", async () => {
    const question = await make({ kind: "question" });
    expect(await refused(await status(question.number, { action: "answer", text: "Yes." }), 403, "not_allowed")).toBe(
      `An agent may not answer ${question.number}: that closes the comment, so a person decides. Reply with your suggestion instead.`,
    );
    const after = commentSchema.parse(await (await app.request(`/api/comments/${question.number}`)).json());
    expect(after.status).toBe("open");
    expect(after.thread.map((e) => e.type)).toEqual(["created", "cleared"]);
  });

  it("and does not mark won't do, even while it holds the comment", async () => {
    const comment = await make();
    await ok(await status(comment.number, { action: "claim" }));
    expect(await refused(await status(comment.number, { action: "wont_do", text: "Not needed." }), 403, "not_allowed")).toBe(
      `An agent may not mark won't do ${comment.number}: that closes the comment, so a person decides. Reply with your suggestion instead.`,
    );
    expect(commentSchema.parse(await (await app.request(`/api/comments/${comment.number}`)).json()).status).toBe("in_progress");
  });

  it("a comment that does not exist is not found, whoever asks", async () => {
    await refused(await status("SAMPLE-99999", { action: "answer", text: "Yes." }), 404, "not_found");
  });
});

describe("the brief", () => {
  it("is the comment as Markdown, with its thread", async () => {
    const comment = await make({ text: "Show refunds too." });
    await ok(await post(`/api/comments/${comment.number}/replies`, { text: "Which month?" }));
    const response = await app.request(`/api/comments/${comment.number}/brief`);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
    const brief = await response.text();
    expect(brief.startsWith(`# ${comment.number}: Change, open\n`)).toBe(true);
    expect(brief).toContain("> Show refunds too.");
    expect(brief).toContain("- Used at: `src/dashboard/components/sales-figures.tsx:22`");
    expect(brief).toMatch(/Agent replied:\n\n {2}> Which month\?/);
  });

  it("of a comment that does not exist is not found", async () => {
    await refused(await app.request("/api/comments/SAMPLE-99999/brief"), 404, "not_found");
  });
});

describe("the list's filters", () => {
  const list = async (query: string) => {
    const response = await app.request(`/api/projects/filters/comments?${query}`);
    expect(response.status, await response.clone().text()).toBe(200);
    return pageOf(commentSummarySchema).parse(await response.json()).items.map((item) => item.text);
  };

  beforeAll(async () => {
    const at = (file: string, usedIn: string[] = []) => exampleAnchor({ pp_id: `${file}:5:4`, usage_chain: usedIn.map((place) => `${place}:3:2`) });
    await make({ text: "a", page: { ...exampleNewComment().page, url: "http://localhost:3461/products" }, anchor: at("src/products/table.tsx", ["src/layout/shell.tsx"]) }, "filters");
    await make({ text: "b", kind: "bug", page: { ...exampleNewComment().page, url: "http://localhost:3461/products?page=2" }, anchor: at("src/products/row.tsx") }, "filters");
    await make({ text: "c", kind: "question", page: { ...exampleNewComment().page, url: "http://localhost:3461/products-old?tab=1" }, anchor: at("src/products-old/table.tsx") }, "filters");
    const d = await make({ text: "d", page: { ...exampleNewComment().page, url: "http://localhost:3461/orders" }, anchor: at("src/orders/table.tsx") }, "filters");
    await ok(await status(d.number, { action: "claim" }));
  });

  it("by status, one or several", async () => {
    expect(await list("status=in_progress")).toEqual(["d"]);
    expect(await list("status=open,in_progress")).toEqual(["d", "c", "b", "a"]);
  });

  it("by kind", async () => {
    expect(await list("kind=bug,question")).toEqual(["c", "b"]);
  });

  it("by page: its addresses with a query count, a page that only starts the same does not", async () => {
    expect(await list("page=/products")).toEqual(["b", "a"]);
    expect(await list("page=/products_old")).toEqual([]); // _ is not "any character"
    expect(await list("page=/Products")).toEqual([]); // addresses tell capitals apart
  });

  it("by file or folder, anywhere in the code places; a folder whose name only starts the same does not count", async () => {
    expect(await list("file=src/products")).toEqual(["b", "a"]);
    expect(await list("file=src/products/")).toEqual(["b", "a"]);
    expect(await list("file=src/products/row.tsx")).toEqual(["b"]);
    expect(await list("file=src/layout")).toEqual(["a"]); // where it is used counts too
    expect(await list("file=src/nowhere")).toEqual([]);
    expect(await list("file=readable")).toEqual([]); // a word in the code places that is not a file name
    expect(await list("file=src/products_old")).toEqual([]); // _ is not "any character": src/products-old is another folder
  });

  it("filters together", async () => {
    expect(await list("page=/products&kind=bug")).toEqual(["b"]);
  });

  it("claimed by me: only what whoever asks holds", async () => {
    const mine = async (as: As) => {
      const response = await app.request("/api/projects/mine/comments?mine=true", { headers: as === "agent" ? { [ACTING_AS_HEADER]: "agent" } : {} });
      return pageOf(commentSummarySchema).parse(await response.json()).items.map((item) => item.text);
    };
    const a = await make({ text: "agent's" }, "mine");
    const b = await make({ text: "person's" }, "mine");
    await make({ text: "nobody's" }, "mine");
    await ok(await status(a.number, { action: "claim" }));
    await ok(await status(b.number, { action: "claim" }, "author"));
    expect(await mine("agent")).toEqual(["agent's"]);
    expect(await mine("author")).toEqual(["person's"]);
    const refused = await app.request("/api/projects/mine/comments?mine=yes");
    expect(refused.status).toBe(400);
  });

  it("refuses a filter it does not know the value of", async () => {
    const response = await app.request("/api/projects/filters/comments?status=closed");
    expect(response.status).toBe(400);
    const page = await app.request("/api/projects/filters/comments?page=products");
    expect(page.status).toBe(400);
  });
});

describe("the home screen's project cards", () => {
  it("count each project's comments by where they stand, and say when the last one came in", async () => {
    await db.store.saveProject({ key: "cards", name: "Cards test", allowedOrigins: ["http://localhost:3999"], sharedFolders: [] });
    const cardsOf = async () => projectCardsSchema.parse(await (await app.request("/api/projects")).json()).items.find((card) => card.key === "cards")!;
    expect(await cardsOf()).toEqual({ key: "cards", name: "Cards test", comments: 0, for_me: 0, waiting: 0, in_progress: 0, fixed: 0, done: 0, last_comment_at: null, role: "Owner", permissions: [...PERMISSIONS], app_address: "http://localhost:3999" });

    await make({}, "cards"); // left waiting
    const worked = await make({}, "cards");
    const fixed = await make({}, "cards");
    const declined = await make({}, "cards");
    const reopened = await make({}, "cards");
    await ok(await status(worked.number, { action: "claim" }));
    await ok(await status(fixed.number, { action: "claim" }));
    await ok(await post(`/api/comments/${fixed.number}/fix`, { commit: COMMIT, note: "Done." }));
    await ok(await status(declined.number, { action: "wont_do", text: "Kept as it is." }, "author"));
    // Reopening is not an action yet (it comes with accepting, 12.1): set straight in the database.
    await db.arrange.setStatus("cards", Number(reopened.number.split("-").at(-1)), "reopened");
    expect(commentSchema.parse(await (await app.request(`/api/comments/${reopened.number}`)).json()).status).toBe("reopened");

    const card = await cardsOf();
    expect(card).toMatchObject({ comments: 5, waiting: 2, in_progress: 1, fixed: 1, done: 1 });
    expect(card.last_comment_at).toBe(reopened.created_at);
  });
});
