// A review build and a deploy, the whole way (M3 step 17; review builds are step 7, D-115, design.md
// 4.6; deploys are step 8, D-118, 12.3). The sample app is built once with `pinpoint-build next build`
// as the demo site (PINPOINT_ENVIRONMENT=demo): its pages carry short opaque ids instead of
// file:line, and it is served at its own address, as a team's demo site would be. Ada adds that
// address to the project and makes a CI key.
//
// 1. A comment on the review site has no place in the code until CI's `pinpoint upload-build` sends
//    the build's manifest; then it points at the right file, line and tag.
// 2. A comment on the demo site is fixed by a commit saying "Fixes SAMPLE-N"; CI's `pinpoint deploy
//    --env demo` reads that commit among those that went out, links the fix, and makes it live.
//
// The build goes into a folder of its own and is served on port 3462, so the app running for the
// other tests is not disturbed. About two minutes of building.
import { execFile, spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, request, test, type APIRequestContext, type Browser } from "@playwright/test";
import { agentFolder } from "./agent-folder";
import { choose, pageErrors, send, widget } from "./pinpoint";
import { ASKED, OWNER, PASSWORD, PICTURES_NOT_ROUTED_IN_WEBKIT, routeToTeam, signInWidget, startTeamServer, type TeamServer } from "./team-server";

test.skip(({ browserName }) => browserName === "webkit", PICTURES_NOT_ROUTED_IN_WEBKIT);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SAMPLE = path.join(ROOT, "apps", "sample");
const DIST = ".next-pinpoint-e2e";
const REVIEW = "http://localhost:3462";
const CLI = path.join(ROOT, "packages", "cli", "bin", "pinpoint.mjs");

let team: TeamServer;
let site: ChildProcess | undefined;
let api: APIRequestContext;
let ciKey = "";
let agentKey = "";

// Tried twice: on Windows a file just written can be held for a moment (the virus scanner), which
// once failed a build with "UNKNOWN: unknown error, read" (26 Dec 2026); the next build passed.
async function buildReview(): Promise<void> {
  try {
    await buildOnce();
  } catch {
    await buildOnce();
  }
}

function buildOnce(): Promise<void> {
  fs.rmSync(path.join(SAMPLE, DIST), { recursive: true, force: true, maxRetries: 10 });
  return new Promise((resolve, reject) => {
    execFile(
      "npm",
      ["run", "build:pinpoint"],
      { cwd: SAMPLE, env: { ...process.env, SAMPLE_DIST_DIR: DIST, PINPOINT_ENVIRONMENT: "demo", NEXT_PUBLIC_PINPOINT_SERVER: ASKED, NEXT_TELEMETRY_DISABLED: "1" }, shell: true, maxBuffer: 64 * 1024 * 1024 },
      (err, stdout, stderr) => (err ? reject(new Error(`${err.message}\n${stdout}\n${stderr}`)) : resolve()),
    );
  });
}

// Pinpoint's command, run as CI runs it (the CI key) or as Ada's agent does (her agent's key), with
// the team server in its environment.
function pinpoint(args: string[], key = ciKey): { status: number | null; out: string } {
  const ran = spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8", env: { ...process.env, PINPOINT_SERVER: team.url, PINPOINT_KEY: key } });
  return { status: ran.status, out: ran.stdout + ran.stderr };
}

// Ada comments on the line under the dashboard's heading on the demo site; gives its number.
async function commentOnDemo(browser: Browser, text: string): Promise<{ number: string; errors: string[]; close: () => Promise<void> }> {
  const context = await browser.newContext();
  await routeToTeam(context, team);
  const page = await context.newPage();
  const errors = pageErrors(page);
  await signInWidget(page, context, REVIEW);
  await widget(page, ".fold-button").click();
  await expect(widget(page, ".toolbar .button.main")).toHaveAttribute("aria-pressed", "true");
  await choose(page, page.getByText("How the shop did in November 2026.", { exact: true }));
  await page.keyboard.press("Enter");
  const number = await send(page, text, { wholeScreen: false });
  return { number, errors, close: () => context.close() };
}

test.beforeAll(async () => {
  test.setTimeout(600_000);
  team = await startTeamServer(3481);
  await buildReview();
  site = spawn(process.execPath, [path.join(ROOT, "node_modules", "next", "dist", "bin", "next"), "start", "-p", "3462"], {
    cwd: SAMPLE,
    env: { ...process.env, SAMPLE_DIST_DIR: DIST, NEXT_TELEMETRY_DISABLED: "1" },
    stdio: "ignore",
  });
  await expect.poll(async () => (await fetch(REVIEW).catch(() => null))?.status ?? 0, { timeout: 60_000, message: "the review site did not start" }).toBe(200);

  // Ada, away from the browser: signed in, the demo site's address added, a CI key made.
  api = await request.newContext({ baseURL: team.url });
  expect((await api.post("/api/auth/sign-in", { data: { email: OWNER.email, password: PASSWORD } })).status()).toBe(200);
  const settings = (await (await api.get("/api/projects/sample/settings")).json()) as { name: string; allowed_origins: string[]; shared_folders: string[] };
  const changed = await api.put("/api/projects/sample/settings", { data: { name: settings.name, allowed_origins: [...settings.allowed_origins, REVIEW], shared_folders: settings.shared_folders } });
  expect(changed.status(), await changed.text()).toBe(200);
  const made = await api.post("/api/projects/sample/keys", { data: { name: "CI", role: "CI", ends_in_days: null } });
  expect(made.status(), await made.text()).toBe(201);
  ciKey = ((await made.json()) as { token: string }).token;
  const agent = await api.post("/api/projects/sample/keys", { data: { name: "Laptop agent", role: "Agent", ends_in_days: null } });
  expect(agent.status(), await agent.text()).toBe(201);
  agentKey = ((await agent.json()) as { token: string }).token;
});

test.afterAll(async () => {
  await api?.dispose();
  site?.kill();
  await team?.stop();
  fs.rmSync(path.join(SAMPLE, DIST), { recursive: true, force: true, maxRetries: 10 });
});

type Place = { file: string; line: number; tag: string | null };
type Saved = { status: string; environment: string; code_location: { source: string; drawn_at: Place | null; leading: Place | null } };
const read = async (number: string) => (await (await api.get(`/api/comments/${number}`)).json()) as Saved;

test("a comment on a review build gets its place in the code once CI uploads the build", async ({ browser }) => {
  test.setTimeout(240_000);
  const { number, errors, close } = await commentOnDemo(browser, `e2e review build ${Date.now()}: say which shop.`);

  // The review site's pages carry opaque ids, not file:line; with no manifest yet, no place.
  const sample = await (await fetch(REVIEW)).text();
  const ids = [...sample.matchAll(/data-pp="([^"]+)"/g)].map((m) => m[1]!);
  expect(ids.length).toBeGreaterThan(10);
  expect(ids.some((id) => id.includes(".tsx:"))).toBe(false);
  expect((await read(number)).code_location).toMatchObject({ source: "none", leading: null });

  // CI's step: the build's manifest uploaded with the CI key.
  const upload = pinpoint(["upload-build", "--dir", SAMPLE]);
  expect(upload.status, upload.out).toBe(0);
  expect(upload.out).toContain("1 comment made on it now has its places in the code.");

  // Now the comment points at the source: drawn by the <p> in the shared PageHeader, and led from
  // where the dashboard uses PageHeader with this line, where an agent would change it (4.5).
  const located = (await read(number)).code_location;
  expect(located.source).toBe("manifest");
  const lineOf = (file: string, line: number) => fs.readFileSync(path.join(SAMPLE, file), "utf8").split(/\r?\n/)[line - 1] ?? "";
  expect(located.drawn_at).toMatchObject({ file: "src/components/page-header.tsx", tag: "p" });
  expect(lineOf(located.drawn_at!.file, located.drawn_at!.line)).toContain("<p");
  expect(located.leading).toMatchObject({ file: "src/app/page.tsx", tag: "PageHeader" });
  expect(lineOf(located.leading!.file, located.leading!.line)).toContain('line="How the shop did in November 2026."');

  await close();
  expect(errors.filter((e) => !/status of 401/.test(e))).toEqual([]);
});

test("a deploy to demo makes live the fixes that went out: one its commit names, one an agent linked before", async ({ browser }) => {
  test.setTimeout(300_000);
  const named = await commentOnDemo(browser, `e2e deploy, named ${Date.now()}: say which shop.`);
  const linked = await commentOnDemo(browser, `e2e deploy, linked ${Date.now()}: say which month.`);
  expect(await read(named.number)).toMatchObject({ status: "open", environment: "demo" });

  const folder = agentFolder();
  try {
    // One fix linked before the deploy: Ada's agent marks the comment fixed with its commit.
    folder.git("commit", "-q", "--allow-empty", "-m", "Say which month under the heading");
    const early = folder.git("rev-parse", "HEAD");
    const claimed = pinpoint(["claim", linked.number, "--dir", folder.dir], agentKey);
    expect(claimed.status, claimed.out).toBe(0);
    const marked = pinpoint(["fixed", linked.number, "The line now says the month.", "--commit", "HEAD", "--dir", folder.dir], agentKey);
    expect(marked.status, marked.out).toBe(0);
    expect(await read(linked.number)).toMatchObject({ status: "fixed" });

    // The other named in a commit message, the way a team writes it.
    folder.git("commit", "-q", "--allow-empty", "-m", `Name the shop under the heading\n\nFixes ${named.number}`);
    const fix = folder.git("rev-parse", "HEAD");

    // CI's step after putting that commit on demo: both fixes went out, so both are live.
    const deployed = pinpoint(["deploy", "--env", "demo", "--dir", folder.dir]);
    expect(deployed.status, deployed.out).toBe(0);
    expect(deployed.out).toContain(`recorded the deploy of ${fix.slice(0, 7)} to demo`);
    // Listed by number: the named comment was made first.
    expect(deployed.out).toContain(`live on demo now: ${named.number}, ${linked.number}.`);
    const after = async (number: string) => (await (await api.get(`/api/comments/${number}`)).json()) as { status: string; fix_commit: string | null };
    expect(await after(named.number)).toMatchObject({ status: "live", fix_commit: fix });
    expect(await after(linked.number)).toMatchObject({ status: "live", fix_commit: early });

    // A second deploy of the same commit changes nothing.
    const again = pinpoint(["deploy", "--env", "demo", "--dir", folder.dir]);
    expect(again.out).toContain("it was already the live commit");
    expect(again.out).toContain("no comments went live.");
  } finally {
    folder.remove();
  }

  for (const made of [named, linked]) {
    await made.close();
    expect(made.errors.filter((e) => !/status of 401/.test(e))).toEqual([]);
  }
});
