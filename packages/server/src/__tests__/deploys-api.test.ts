// Deploys and "live" (design.md 12.3, D-118, M3 step 8): CI says which commit is now on an
// environment and which went out with it; fixed comments made there whose fix went out become
// live, and `Fixes` in a message that went out links the fix. Only this project's own numbers count,
// and only ones that are real comments. Local mode, like the M2 tests; who may report a deploy on a
// team server is in keys-api.test.ts.
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { apiErrorSchema, commentSchema, commitLinksSchema, deployAnswerSchema, environmentStateSchema, formatBrief, type Comment, type DeployReport } from "@pinpointjs/shared";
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

const commitId = () => crypto.randomBytes(20).toString("hex");

// Acting as this machine's owner (local mode), or as the agent, which may not report deploys.
const call = (method: string, pathname: string, body?: unknown, asAgent = false) =>
  app.request(pathname, {
    method,
    headers: { "Content-Type": "application/json", ...(asAgent ? { [ACTING_AS_HEADER]: "agent" } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

async function ok(response: Response, status = 200): Promise<unknown> {
  const text = await response.text();
  expect(response.status, text).toBe(status);
  return JSON.parse(text);
}

async function refusal(response: Response, status: number): Promise<string> {
  const text = await response.text();
  expect(response.status, text).toBe(status);
  return apiErrorSchema.parse(JSON.parse(text)).error.message;
}

async function commentOn(environment: "local" | "demo" | "production", project = "sample"): Promise<Comment> {
  return commentSchema.parse(await ok(await call("POST", `/api/projects/${project}/comments`, exampleNewComment({ client_id: crypto.randomUUID(), environment })), 201));
}
const read = async (number: string) => commentSchema.parse(await ok(await call("GET", `/api/comments/${number}`)));
const claim = async (number: string, asAgent = false) => ok(await call("POST", `/api/comments/${number}/status`, { action: "claim" }, asAgent));
async function fix(number: string, commit: string): Promise<Comment> {
  await claim(number);
  return commentSchema.parse(await ok(await call("POST", `/api/comments/${number}/fix`, { commit, note: "Shown after refunds." })));
}

const state = async (environment = "demo", project = "sample") => environmentStateSchema.parse(await ok(await call("GET", `/api/projects/${project}/environments/${environment}`)));
async function deploy(report: DeployReport, environment = "demo", project = "sample") {
  return deployAnswerSchema.parse(await ok(await call("POST", `/api/projects/${project}/environments/${environment}/deploys`, report)));
}
const went = (...messages: [string, string][]) => messages.map(([commit, message]) => ({ commit, message }));

describe("a deploy (12.3)", () => {
  it("makes live the fixed comments made on that environment whose fix went out, and no others", async () => {
    const [fixCommit, laterFix, deployed] = [commitId(), commitId(), commitId()];
    const onDemo = await commentOn("demo");
    const onLocal = await commentOn("local");
    const notYet = await commentOn("demo");
    await fix(onDemo.number, fixCommit);
    await fix(onLocal.number, fixCommit);
    await fix(notYet.number, laterFix);
    const before = await state();
    expect(before.waiting_fixes).toEqual(expect.arrayContaining([fixCommit, laterFix]));

    const answer = await deploy({ commit: deployed, previous: before.live_commit, commits: went([deployed, "Release"], [fixCommit, "Show revenue after refunds"]), contains: [] });
    expect(answer.live).toContain(onDemo.number);
    expect(answer.live).not.toContain(onLocal.number);
    expect(answer.live).not.toContain(notYet.number);

    const live = await read(onDemo.number);
    expect(live.status).toBe("live");
    expect(live.thread.at(-1)).toMatchObject({ type: "fix_live", by: null, from_status: "fixed", to_status: "live", commit: deployed });
    expect(formatBrief(live)).toMatch(/the fix went live on demo in the deploy of `[0-9a-f]{7}`\./);
    // Made on this computer: a deploy to demo is not where it was made.
    expect((await read(onLocal.number)).status).toBe("fixed");

    const after = await state();
    expect(after.live_commit).toBe(deployed);
    expect(after.live_since).not.toBeNull();
    expect(after.waiting_fixes).toContain(laterFix);
    expect(after.waiting_fixes).not.toContain(fixCommit);
  });

  it("never makes live a fix marked with no commit, even one that held a commit before it was reopened (D-164)", async () => {
    const oldFix = commitId();
    const plain = await commentOn("demo");
    await claim(plain.number);
    const fixed = commentSchema.parse(await ok(await call("POST", `/api/comments/${plain.number}/fix`, { note: "Changed the words in the settings." })));
    expect(fixed.status).toBe("fixed");
    expect(fixed.fix_commit).toBeNull();
    expect(fixed.thread.at(-1)).toMatchObject({ type: "fix_linked", commit: null, text: "Changed the words in the settings." });
    expect(formatBrief(fixed)).toContain("marked it fixed, with no commit linked:");
    // Fixed in a commit, reopened, then marked fixed again with none: the old commit no longer counts.
    const again = await commentOn("demo");
    await fix(again.number, oldFix);
    await ok(await call("POST", `/api/comments/${again.number}/status`, { action: "reopen", text: "Still wrong." }));
    await claim(again.number);
    expect(commentSchema.parse(await ok(await call("POST", `/api/comments/${again.number}/fix`, { note: "Fixed by hand." }))).fix_commit).toBeNull();
    const answer = await deploy({ commit: commitId(), previous: null, commits: went([oldFix, "Old fix"]), contains: [oldFix] });
    expect(answer.live).not.toContain(plain.number);
    expect(answer.live).not.toContain(again.number);
    expect((await read(again.number)).status).toBe("fixed");
  });

  it("finds a fix made before the last deploy through the commits CI found inside the new one", async () => {
    const oldFix = commitId();
    const waiting = await commentOn("production");
    await fix(waiting.number, oldFix);
    // A deploy whose range did not hold it (it was linked after its commit went out elsewhere).
    expect((await deploy({ commit: commitId(), previous: null, commits: [], contains: [] }, "production")).live).not.toContain(waiting.number);
    const answer = await deploy({ commit: commitId(), previous: null, commits: [], contains: [oldFix] }, "production");
    expect(answer.live).toEqual([waiting.number]);
  });

  it("makes a fix live at once when its commit was already deployed where the comment was made", async () => {
    const shipped = commitId();
    await deploy({ commit: commitId(), previous: null, commits: went([shipped, "Tidy the chart"]), contains: [] });
    const late = await commentOn("demo");
    expect((await fix(late.number, shipped)).status).toBe("live");
    // The same through a commit message from the git hook.
    const another = await commentOn("demo");
    await claim(another.number);
    const { links } = commitLinksSchema.parse(await ok(await call("POST", "/api/projects/sample/commits", { commits: went([shipped, `Fixes ${another.number}`]) })));
    expect(links).toEqual([{ commit: shipped, number: another.number, outcome: "fixed", words: `${another.number} is fixed in ${shipped.slice(0, 7)}, and already live where it was made.` }]);
    expect((await read(another.number)).status).toBe("live");
  });

  // The most a deploy names (1000 commits and 1000 it contains) is more than some databases take in
  // one query (SQL Server takes 2100 values, D-131), and a second deploy repeating most of them adds
  // only the new ones.
  it("keeps every commit of the largest deploy, and only the new ones of a second that repeats them", async () => {
    const [top, later, fresh] = [commitId(), commitId(), commitId()];
    const commits = Array.from({ length: 1000 }, () => commitId());
    const contains = Array.from({ length: 1000 }, () => commitId());
    await deploy({ commit: top, previous: null, commits: went(...commits.map((c): [string, string] => [c, "Change"])), contains }, "production");
    for (const commit of [commits.at(-1)!, contains.at(-1)!]) {
      const made = await commentOn("production");
      expect((await fix(made.number, commit)).status).toBe("live");
    }
    await deploy({ commit: later, previous: top, commits: went(...commits.map((c): [string, string] => [c, "Change"])), contains: [...contains.slice(0, 999), fresh] }, "production");
    const made = await commentOn("production");
    expect((await fix(made.number, fresh)).status).toBe("live");
    // A commit keeps the first deploy that held it.
    const first = await commentOn("production");
    expect((await fix(first.number, commits[0]!)).thread.at(-1)).toMatchObject({ type: "fix_live", commit: top });
  });
});

describe("Fixes in a commit that went out (D-118)", () => {
  it("links the fix whoever made the commit, keeps who was working on it, and goes live", async () => {
    const open = await commentOn("demo");
    const held = await commentOn("demo");
    await claim(held.number, true); // the agent is working on it
    const mentioned = await commentOn("demo");
    const shipped = commitId();
    const answer = await deploy({ commit: shipped, previous: null, commits: went([shipped, `Fixes ${open.number} and ${held.number}\n\nSee ${mentioned.number}`]), contains: [] });
    const short = shipped.slice(0, 7);
    expect(answer.links).toEqual([
      { commit: shipped, number: open.number, outcome: "fixed", words: `${open.number} is fixed in ${short}, and already live where it was made.` },
      { commit: shipped, number: held.number, outcome: "fixed", words: `${held.number} is fixed in ${short}, and already live where it was made.` },
      { commit: shipped, number: mentioned.number, outcome: "mentioned", words: `${mentioned.number}: mentioned in ${short}.` },
    ]);
    expect(answer.live).toEqual([open.number, held.number]);

    const wasOpen = await read(open.number);
    expect(wasOpen).toMatchObject({ status: "live", fix_commit: shipped, claimed_by: null });
    const linked = wasOpen.thread.find((e) => e.type === "fix_linked");
    expect(linked).toMatchObject({ from_status: "open", to_status: "fixed", text: `Fixes ${open.number} and ${held.number}\n\nLinked by the deploy to demo.` });
    expect((await read(held.number)).claimed_by?.name).toBe("Agent");
    expect((await read(mentioned.number)).status).toBe("open");
  });

  it("only mentions a comment that is already fixed, and changes nothing when sent again", async () => {
    const done = await commentOn("demo");
    await fix(done.number, commitId());
    const shipped = commitId();
    const report = { commit: shipped, previous: null, commits: went([shipped, `Fixes ${done.number}`]), contains: [] };
    expect((await deploy(report)).links[0]!.words).toBe(`${done.number}: mentioned in ${shipped.slice(0, 7)}. The commit says it fixes this, but it is already fixed.`);
    expect((await deploy(report)).links[0]!.outcome).toBe("already");
  });
});

describe("only this project's real comments (D-118)", () => {
  it("passes by numbers with another key, and says so for one of ours that is not there", async () => {
    const elsewhere = await commentOn("demo", "other");
    const shipped = commitId();
    const message = `Fixes ${elsewhere.number}, SAMPLE-999999\n\nMoved to UTF-8, see ISO-8601 and RFC-3339.`;
    const answer = await deploy({ commit: shipped, previous: null, commits: went([shipped, message]), contains: [] });
    expect(answer.links).toEqual([{ commit: shipped, number: "SAMPLE-999999", outcome: "not_found", words: "There is no SAMPLE-999999 on this project, so nothing changed." }]);
    expect((await read(elsewhere.number)).status).toBe("open");
    // The git hook's route reads them the same way.
    const { links } = commitLinksSchema.parse(await ok(await call("POST", "/api/projects/sample/commits", { commits: went([shipped, message]) })));
    expect(links.map((l) => l.number)).toEqual(["SAMPLE-999999"]);
  });
});

describe("what a deploy refuses", () => {
  it("local, an environment that does not exist, someone without report, and a report not in its shape", async () => {
    const report = { commit: commitId(), previous: null, commits: [], contains: [] };
    expect(await refusal(await call("POST", "/api/projects/sample/environments/local/deploys", report), 400)).toBe("local is a developer's own computer, so it has no deploys. Deploy to demo or production.");
    expect(await refusal(await call("GET", "/api/projects/sample/environments/staging"), 400)).toBe('There is no environment called "staging". Deploy to demo or production.');
    expect(await refusal(await call("POST", "/api/projects/sample/environments/demo/deploys", report, true), 403)).toMatch(/report builds and deploys/);
    expect(await refusal(await call("POST", "/api/projects/sample/environments/demo/deploys", { ...report, commit: "abc" }), 400)).toMatch(/^The deploy was not recorded\./);
    expect(await refusal(await call("POST", "/api/projects/nowhere/environments/demo/deploys", report), 404)).toBe("There is no project with that key.");
  });
});
