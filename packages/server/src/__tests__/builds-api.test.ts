// Review builds (design.md 4.6, D-018, M3 step 7): CI sends a build's list, then only the pieces
// the server lacks; a comment made on that build gets its file and line from them, at once or, if
// it came first, when the build is complete. Local mode, like the M2 tests; who may upload on a
// team server is in keys-api.test.ts.
import crypto from "node:crypto";
import os from "node:os";
import path from "node:path";
import { apiErrorSchema, buildAnswerSchema, commentSchema, pieceAnswerSchema, type BuildUpload, type Comment, type Piece } from "@pinpointjs/shared";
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
const sha = (text: string) => crypto.createHash("sha256").update(text).digest("hex");

// Two files of a build, written as the build plugin writes them: one piece per file, its text JSON.
// The shared card is in a shared folder of the seeded sample project (src/components).
function pieces(salt = "") {
  const card: Piece = {
    file: "src/components/figure-card.tsx",
    code: "h2k8w1q0",
    elements: [
      { line: 10, col: 2, tag: "div", kind: "drawn", component: "FigureCard" },
      { line: 14, col: 6, tag: "p", kind: "drawn", component: `FigureCard${salt}` },
    ],
    noRoot: [],
  };
  // `salt` makes each test's pieces its own, without moving any place.
  const page: Piece = { file: "src/app/page.tsx", code: "9fz0c3m7", elements: [{ line: 9, col: 4, tag: "FigureCard", kind: "usage", component: "DashboardPage" }], noRoot: salt ? [`Layout${salt}`] : [] };
  return [card, page].map((piece) => ({ piece, text: JSON.stringify(piece), fingerprint: sha(JSON.stringify(piece)) }));
}

function manifest(commit: string, files: ReturnType<typeof pieces>, project = "sample"): BuildUpload {
  return {
    project,
    commit,
    changed: false,
    created_at: "2026-12-23T09:00:00.000Z",
    shared_folders: ["src/components"],
    files: Object.fromEntries(files.map((f) => [f.piece.code, { file: f.piece.file, piece: f.fingerprint }])),
  };
}

// Acting as this machine's owner (local mode), or as the agent, which may not upload.
const call = (method: string, pathname: string, body: string | undefined, asAgent = false) =>
  app.request(pathname, {
    method,
    headers: { "Content-Type": "application/json", ...(asAgent ? { [ACTING_AS_HEADER]: "agent" } : {}) },
    ...(body !== undefined ? { body } : {}),
  });

async function sendBuild(list: BuildUpload, project = "sample") {
  const response = await call("POST", `/api/projects/${project}/builds`, JSON.stringify(list));
  expect(response.status, await response.clone().text()).toBe(200);
  return buildAnswerSchema.parse(await response.json());
}

async function sendPiece(text: string, fingerprint = sha(text), project = "sample") {
  const response = await call("PUT", `/api/projects/${project}/pieces/${fingerprint}`, text);
  expect(response.status, await response.clone().text()).toBe(200);
  return pieceAnswerSchema.parse(await response.json());
}

async function refusal(response: Response, status: number): Promise<string> {
  const text = await response.text();
  expect(response.status, text).toBe(status);
  return apiErrorSchema.parse(JSON.parse(text)).error.message;
}

// A comment on the shared card's <p>, used inside the page: ids as a stamped build writes them.
const ON_BUILD = exampleAnchor({ pp_id: "h2k8w1q01", usage_chain: ["9fz0c3m70"] });
async function commentOn(commit: string, project = "sample"): Promise<Comment> {
  const response = await call("POST", `/api/projects/${project}/comments`, JSON.stringify(exampleNewComment({ client_id: crypto.randomUUID(), commit, environment: "demo", anchor: ON_BUILD, tag: "p" })));
  expect(response.status, await response.clone().text()).toBe(201);
  return commentSchema.parse(await response.json());
}
const read = async (number: string) => commentSchema.parse(await (await app.request(`/api/comments/${number}`)).json());

describe("uploading a build (D-018)", () => {
  it("asks only for the pieces it does not have, and stores each once", async () => {
    const files = pieces(crypto.randomUUID());
    const first = await sendBuild(manifest(commitId(), files));
    expect(first.files).toBe(2);
    expect(first.missing.sort()).toEqual(files.map((f) => f.fingerprint).sort());
    for (const f of files) expect((await sendPiece(f.text)).stored).toBe(true);
    // Sent again (a retry), it is already there.
    expect((await sendPiece(files[0]!.text)).stored).toBe(false);
    // The next build of unchanged files asks for nothing.
    expect((await sendBuild(manifest(commitId(), files))).missing).toEqual([]);
  });

  it("refuses a piece whose text is not its fingerprint, one no build lists, and one that is not a piece", async () => {
    const files = pieces(crypto.randomUUID());
    await sendBuild(manifest(commitId(), files));
    const wrong = await call("PUT", `/api/projects/sample/pieces/${files[0]!.fingerprint}`, files[1]!.text);
    expect(await refusal(wrong, 400)).toBe("The piece was not saved. Its text does not match its fingerprint.");
    const stray = JSON.stringify({ ...files[0]!.piece, file: "src/stray.tsx" });
    expect(await refusal(await call("PUT", `/api/projects/sample/pieces/${sha(stray)}`, stray), 404)).toBe("The piece was not saved. No build of this project lists it: send the build's list first.");
    // Listed on another project's build only: still not this project's to send.
    expect(await refusal(await call("PUT", `/api/projects/other/pieces/${files[0]!.fingerprint}`, files[0]!.text), 404)).toMatch(/No build of this project lists it/);
    const notPiece = JSON.stringify({ file: "src/x.tsx" });
    await sendBuild({ ...manifest(commitId(), files), files: { zzzzzzzz: { file: "src/x.tsx", piece: sha(notPiece) } } });
    expect(await refusal(await call("PUT", `/api/projects/sample/pieces/${sha(notPiece)}`, notPiece), 400)).toMatch(/^The piece was not saved\./);
  });

  it("refuses a build without a commit, or for another project", async () => {
    const files = pieces();
    expect(await refusal(await call("POST", "/api/projects/sample/builds", JSON.stringify({ ...manifest(commitId(), files), commit: null })), 400)).toMatch(/^The build was not saved\./);
    expect(await refusal(await call("POST", "/api/projects/sample/builds", JSON.stringify(manifest(commitId(), files, "other"))), 400)).toBe("The build was not saved. Its manifest is for the project other, not sample.");
  });

  it("is not for an agent: uploading needs report, which the Agent role does not have", async () => {
    const response = await call("POST", "/api/projects/sample/builds", JSON.stringify(manifest(commitId(), pieces())), true);
    expect(response.status).toBe(403);
  });
});

describe("a comment made on a review build", () => {
  it("gets its file, line, tag and component from the build's manifest, leading outside the shared folders", async () => {
    const commit = commitId();
    const files = pieces(crypto.randomUUID());
    await sendBuild(manifest(commit, files));
    for (const f of files) await sendPiece(f.text);
    const made = await commentOn(commit);
    expect(made.code_location.source).toBe("manifest");
    expect(made.code_location.drawn_at).toMatchObject({ file: "src/components/figure-card.tsx", line: 14, col: 6, tag: "p", shared: true });
    expect(made.code_location.used_at).toEqual([{ id: "9fz0c3m70", file: "src/app/page.tsx", line: 9, col: 4, tag: "FigureCard", component: "DashboardPage", shared: false }]);
    expect(made.code_location.leading?.file).toBe("src/app/page.tsx");
    // The brief reads like a local one.
    const brief = await (await app.request(`/api/comments/${made.number}/brief`)).text();
    expect(brief).toContain("- Used at: `src/app/page.tsx:9` (`<FigureCard> in DashboardPage`)");
  });

  it("made before its build arrived, is placed when the build's last piece is stored", async () => {
    const commit = commitId();
    const made = await commentOn(commit);
    expect(made.code_location.source).toBe("none");
    const files = pieces(crypto.randomUUID());
    await sendBuild(manifest(commit, files));
    expect((await read(made.number)).code_location.source).toBe("none"); // the list alone is not enough
    expect((await sendPiece(files[0]!.text)).placed).toBe(0);
    expect((await sendPiece(files[1]!.text)).placed).toBe(1);
    expect((await read(made.number)).code_location.leading?.file).toBe("src/app/page.tsx");
  });

  it("is placed at once when an unchanged rebuild's pieces are all there already", async () => {
    const files = pieces(crypto.randomUUID());
    await sendBuild(manifest(commitId(), files));
    for (const f of files) await sendPiece(f.text);
    const commit = commitId();
    const made = await commentOn(commit);
    expect((await sendBuild(manifest(commit, files))).missing).toEqual([]);
    expect((await read(made.number)).code_location.source).toBe("manifest");
  });

  it("uses its own project's build only, and keeps places it already has", async () => {
    const commit = commitId();
    const files = pieces(crypto.randomUUID());
    await sendBuild(manifest(commit, files, "other"), "other");
    for (const f of files) await sendPiece(f.text, f.fingerprint, "other");
    expect((await commentOn(commit, "sample")).code_location.source).toBe("none");
    // A local comment on the same commit has readable places; a build arriving never changes them.
    const local = commentSchema.parse(await (await call("POST", "/api/projects/sample/comments", JSON.stringify(exampleNewComment({ client_id: crypto.randomUUID(), commit })))).json());
    await sendBuild(manifest(commit, files));
    expect((await read(local.number)).code_location.source).toBe("readable");
  });

  it("a newer upload of the same commit replaces its list", async () => {
    const commit = commitId();
    const files = pieces(crypto.randomUUID());
    await sendBuild(manifest(commit, files));
    for (const f of files) await sendPiece(f.text);
    await sendBuild(manifest(commit, [files[1]!])); // the card's file is no longer listed
    const made = await commentOn(commit);
    expect(made.code_location.drawn_at).toBeNull();
    expect(made.code_location.used_at.map((p) => p.file)).toEqual(["src/app/page.tsx"]);
  });
});
