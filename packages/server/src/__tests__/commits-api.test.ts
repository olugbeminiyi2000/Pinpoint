// Commits whose messages name comments (design.md 12.4, D-091, D-113): `Fixes SAMPLE-12` links the
// fix as `pinpoint fixed` would, by the same rules; other numbers are mentions; nothing twice.
// Local mode, acting as the agent or the author like the M2 tests; who may fix in team mode is in
// roles-api.test.ts.
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { apiErrorSchema, commentSchema, commitLinksSchema, waitingAnswerSchema, type Comment, type CommitLink, type WaitingAnswer } from "@pinpointjs/shared";
import { exampleNewComment } from "@pinpointjs/shared/testing";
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
  await db.store.saveProject({ key: "other", name: "Other", allowedOrigins: [], sharedFolders: [] });
  const author = await db.store.savePerson("reviewer@localhost", "Local reviewer");
  const agent = await db.store.savePerson("agent@localhost", "Agent");
  const nowhere = path.join(os.tmpdir(), "pinpoint-no-pictures");
  app = makeApp({ store: db.store, pictures: new DiskStorage(nowhere), secret: crypto.randomBytes(32), publicUrl: "http://localhost:3475", widgetDir: nowhere, author, agent });
});

afterAll(async () => {
  await db?.drop();
});

type As = "agent" | "author";
const post = (pathname: string, body: unknown, as: As = "agent") =>
  app.request(pathname, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(as === "agent" ? { [ACTING_AS_HEADER]: "agent" } : {}) },
    body: JSON.stringify(body),
  });
const make = async (project = "sample"): Promise<Comment> =>
  commentSchema.parse(await (await post(`/api/projects/${project}/comments`, exampleNewComment({ client_id: crypto.randomUUID() }), "author")).json());
const read = async (number: string): Promise<Comment> => commentSchema.parse(await (await app.request(`/api/comments/${number}`)).json());
// A new commit id each time, so tests never see each other's commits.
const commitId = () => crypto.randomBytes(20).toString("hex");

async function report(message: string, commit = commitId(), as: As = "agent", project = "sample"): Promise<CommitLink[]> {
  const response = await post(`/api/projects/${project}/commits`, { commits: [{ commit, message }] }, as);
  expect(response.status, await response.clone().text()).toBe(200);
  return commitLinksSchema.parse(await response.json()).links;
}

describe("Fixes in a commit message", () => {
  it("claims and fixes an open comment in one step, with the message's first line as the note", async () => {
    const c = await make();
    const commit = commitId();
    expect(await report(`Totals count refunds\n\nFixes ${c.number}`, commit)).toEqual([
      { commit, number: c.number, outcome: "fixed", words: `${c.number} is fixed in ${commit.slice(0, 7)}.` },
    ]);
    const after = await read(c.number);
    expect([after.status, after.claimed_by?.name, after.fix_commit]).toEqual(["fixed", "Agent", commit]);
    expect(after.thread.slice(2).map((e) => [e.type, e.by?.name, e.from_status, e.to_status, e.text, e.commit])).toEqual([
      ["claimed", "Agent", "open", "in_progress", null, null],
      ["fix_linked", "Agent", "in_progress", "fixed", "Totals count refunds", commit],
    ]);
  });

  // Claimed and fixed are written in one transaction, often in the same millisecond, and on Postgres
  // at exactly the same time: the thread keeps the order they were written in all the same (D-129).
  it("keeps every thread in the order its lines were written, even lines written at the same moment", async () => {
    const comments = await Promise.all(Array.from({ length: 10 }, () => make()));
    await report(`Totals count refunds\n\n${comments.map((c) => `Fixes ${c.number}`).join("\n")}`);
    for (const c of comments) expect((await read(c.number)).thread.map((e) => e.type)).toEqual(["created", "cleared", "claimed", "fix_linked"]);
  });

  it("fixes one its sender already holds", async () => {
    const c = await make();
    expect((await post(`/api/comments/${c.number}/status`, { action: "claim" })).status).toBe(200);
    expect((await report(`Fixes ${c.number}`))[0]!.outcome).toBe("fixed");
    expect((await read(c.number)).thread.map((e) => e.type)).toEqual(["created", "cleared", "claimed", "fix_linked"]);
  });

  it("never takes a comment someone else holds: it is only mentioned, saying so", async () => {
    const c = await make();
    expect((await post(`/api/comments/${c.number}/status`, { action: "claim" }, "author")).status).toBe(200);
    const commit = commitId();
    const [link] = await report(`Quick fix\n\nFixes ${c.number}`, commit);
    expect(link).toEqual({ commit, number: c.number, outcome: "mentioned", words: `${c.number}: mentioned in ${commit.slice(0, 7)}. The commit says it fixes this, but someone else is working on it.` });
    const after = await read(c.number);
    expect([after.status, after.claimed_by?.name, after.fix_commit]).toEqual(["in_progress", "Local reviewer", null]);
    expect(after.thread.at(-1)).toMatchObject({ type: "commit_mentioned", by: { name: "Agent" }, commit, text: "Quick fix\n\nThe commit says it fixes this, but someone else is working on it.", from_status: null, to_status: null });
  });

  it("only mentions one already fixed", async () => {
    const c = await make();
    await report(`Fixes ${c.number}`);
    const [link] = await report(`Fixes ${c.number} better`);
    expect(link!.outcome).toBe("mentioned");
    expect(link!.words).toMatch(/but it is already fixed\.$/);
    expect((await read(c.number)).status).toBe("fixed");
  });
});

describe("other numbers in a message", () => {
  it("are mentioned, changing nothing else; another project's number is passed by, and one of ours that is not there is said so", async () => {
    const c = await make();
    const elsewhere = await make("other");
    const commit = commitId();
    const links = await report(`Tidy the chart (see ${c.number}, ${elsewhere.number} and SAMPLE-99999)`, commit);
    // Only this project's own numbers count (D-118): OTHER-1 is not one of its comments.
    expect(links.map((l) => [l.number, l.outcome])).toEqual([
      [c.number, "mentioned"],
      ["SAMPLE-99999", "not_found"],
    ]);
    expect(links[1]!.words).toBe("There is no SAMPLE-99999 on this project, so nothing changed.");
    const after = await read(c.number);
    expect(after.status).toBe("open");
    expect(after.thread.at(-1)).toMatchObject({ type: "commit_mentioned", text: `Tidy the chart (see ${c.number}, ${elsewhere.number} and SAMPLE-99999)`, commit });
    expect((await read(elsewhere.number)).thread).toHaveLength(2);
  });
});

describe("the same commit again", () => {
  it("changes nothing, whether it was linked or mentioned, as the hook and a deploy report may both send it", async () => {
    const fixedOne = await make();
    const mentionedOne = await make();
    const commit = commitId();
    const message = `Fixes ${fixedOne.number}, see ${mentionedOne.number}`;
    expect((await report(message, commit)).map((l) => l.outcome)).toEqual(["fixed", "mentioned"]);
    const again = await report(message, commit, "author");
    expect(again.map((l) => [l.outcome, l.words])).toEqual([
      ["already", `${fixedOne.number} already has ${commit.slice(0, 7)}; nothing changed.`],
      ["already", `${mentionedOne.number} already has ${commit.slice(0, 7)}; nothing changed.`],
    ]);
    expect((await read(fixedOne.number)).thread).toHaveLength(4);
    expect((await read(mentionedOne.number)).thread).toHaveLength(3);
  });

  it("sent many times at the same moment, is linked once", async () => {
    const c = await make();
    const commit = commitId();
    const all = await Promise.all(Array.from({ length: 8 }, () => report(`Fixes ${c.number}`, commit)));
    expect(all.map((links) => links[0]!.outcome).sort()).toEqual(["already", "already", "already", "already", "already", "already", "already", "fixed"]);
    expect((await read(c.number)).thread.map((e) => e.type)).toEqual(["created", "cleared", "claimed", "fix_linked"]);
  });
});

describe("what the thread, the brief and the saved page say", () => {
  it("shows a mention with its commit", async () => {
    const c = await make();
    const commit = commitId();
    await report(`Chart colours\n\nRefs ${c.number}`, commit);
    const brief = await (await app.request(`/api/comments/${c.number}/brief`)).text();
    expect(brief).toMatch(new RegExp(`Agent mentioned it in commit \`${commit.slice(0, 7)}\`:\\n\\n  > Chart colours`));
    const page = await (await app.request(`/saved/sample/${c.number}`)).text();
    expect(page).toContain(`<strong>Agent</strong> mentioned it in commit <span class="mono">${commit.slice(0, 7)}</span>:`);
  });
});

describe("what is sent", () => {
  it("is checked: a full commit id, a message, at most 100 commits", async () => {
    const bad = async (body: unknown) => {
      const response = await post("/api/projects/sample/commits", body);
      expect(response.status).toBe(400);
      return apiErrorSchema.parse(await response.json()).error.message;
    };
    expect(await bad({ commits: [{ commit: "abc1234", message: "Fixes SAMPLE-1" }] })).toMatch(/^The commits were not read\. .*40 hex/);
    expect(await bad({ commits: [{ commit: commitId(), message: "  " }] })).toMatch(/send the commit's message/);
    expect(await bad({ commits: [] })).toMatch(/send at least one commit/);
    expect(await bad({ commits: Array.from({ length: 101 }, () => ({ commit: commitId(), message: "x" })) })).toMatch(/at most 100 commits/);
  });

  it("a message naming no comment changes nothing and answers no links", async () => {
    expect(await report("Bump the version")).toEqual([]);
  });
});

// The reminder after a commit (D-123): which comments still waiting for a fix point into the files
// a commit changed. Each test has its own project, so the counts are its own.
describe("comments waiting in a commit's files", () => {
  const fresh = async () => {
    const key = `wait${crypto.randomBytes(3).toString("hex")}`;
    // A shared folder, so a comment's leading place (its page's own file) and where it was drawn differ.
    await db.store.saveProject({ key, name: "Waiting test", allowedOrigins: [], sharedFolders: ["src/components"] });
    return key;
  };
  const ask = async (project: string, files: string[]): Promise<WaitingAnswer> => {
    const response = await post(`/api/projects/${project}/waiting-comments`, { files });
    expect(response.status, await response.clone().text()).toBe(200);
    return waitingAnswerSchema.parse(await response.json());
  };

  it("answers those still waiting whose own place is in the files, oldest first, and no others", async () => {
    const key = await fresh();
    const [open, working, fixed, closed] = [await make(key), await make(key), await make(key), await make(key)];
    const lead = open.code_location.leading!.file;
    const drawn = open.code_location.drawn_at!.file;
    // A file only passed through on the way to the page (its frame) is not the comment's own place.
    expect(lead).not.toBe(drawn);
    const frame = open.code_location.used_at.map((p) => p.file).find((f) => f !== lead && f !== drawn)!;
    expect(frame).toBeDefined();
    await post(`/api/comments/${working.number}/status`, { action: "claim" });
    await post(`/api/comments/${fixed.number}/status`, { action: "claim" });
    await post(`/api/comments/${fixed.number}/fix`, { commit: commitId(), note: "Done." });
    const shut = await post(`/api/comments/${closed.number}/status`, { action: "wont_do", text: "Out of scope." }, "author");
    expect(shut.status, await shut.clone().text()).toBe(200);

    const answer = await ask(key, [lead]);
    expect(answer.total).toBe(2);
    expect(answer.comments.map((c) => [c.number, c.status, c.file])).toEqual([
      [open.number, "open", lead],
      [working.number, "in_progress", lead],
    ]);
    expect(answer.comments[0]!.plain_name).toBe(open.plain_name);
    expect((await ask(key, [drawn])).total).toBe(2);
    expect(await ask(key, [frame, "README.md"])).toEqual({ comments: [], total: 0 });
    // Another project's comments in the same files are not this project's.
    expect((await ask(await fresh(), [lead])).total).toBe(0);
  });

  it("sends at most 20 and says how many in all", async () => {
    const key = await fresh();
    const made = [];
    for (let i = 0; i < 22; i++) made.push(await make(key));
    const answer = await ask(key, [made[0]!.code_location.leading!.file]);
    expect(answer.total).toBe(22);
    expect(answer.comments.map((c) => c.number)).toEqual(made.slice(0, 20).map((c) => c.number));
  });

  it("refuses a list with no files", async () => {
    const response = await post(`/api/projects/${await fresh()}/waiting-comments`, { files: [] });
    expect(response.status).toBe(400);
    expect(apiErrorSchema.parse(await response.json()).error.message).toBe("The files were not read. files: send at least one file.");
  });
});
