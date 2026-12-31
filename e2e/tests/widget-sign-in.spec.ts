// The widget signed in on the app's page, in a real browser (design.md 11.2, M3 step 5, D-109). The
// sample app talks to Pinpoint at SERVER (port 3475 unless a round of its own says otherwise), where
// the working server may run in local mode; this test starts its own team server on a throwaway
// database and has the browser hand everything it asks there to that server, so neither the sample
// app nor the working server is touched.
//
// Flow: the widget asks to sign in; pressing Comment opens the sign-in window; the person signs in
// there, comes back to the sign-in page, and presses Sign in; the window closes and the widget is
// signed in; a comment is saved under the person's name; a reload keeps the sign-in; Sign out in
// Help ends it.
import { spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, request, test } from "@playwright/test";
import postgres from "postgres";
import { allowTheApp } from "./allow-app";
import { APP, SERVER, appReady, choose, pageErrors, send, widget } from "./pinpoint";
import { ASKED_PATTERN, PICTURES_NOT_ROUTED_IN_WEBKIT } from "./team-server";

test.skip(({ browserName }) => browserName === "webkit", PICTURES_NOT_ROUTED_IN_WEBKIT);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ADMIN_URL = process.env.PINPOINT_TEST_DATABASE_URL ?? "postgres://pinpoint:pinpoint@127.0.0.1:5434/pinpoint";
const PORT = 3479;
const TEAM = `http://localhost:${PORT}`;
// Where the sample app looks for Pinpoint; the team server is told it is reached there.
const ASKED = SERVER;
const PASSWORD = "correct horse battery";

let server: ChildProcess;
let database: string;

test.beforeAll(async () => {
  database = `pinpoint_e2e_${crypto.randomBytes(5).toString("hex")}`;
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${database}`);
  await admin.end({ timeout: 5 });
  const url = new URL(ADMIN_URL);
  url.pathname = `/${database}`;
  server = spawn(process.execPath, ["--import", "tsx", "src/main.ts"], {
    cwd: path.join(ROOT, "packages", "server"),
    env: { ...process.env, PINPOINT_MODE: "team", PINPOINT_PORT: String(PORT), PINPOINT_PUBLIC_URL: ASKED, PINPOINT_DATABASE_URL: url.toString() },
    stdio: ["ignore", "pipe", "inherit"],
  });
  const code = await new Promise<string>((resolve, reject) => {
    let log = "";
    const timer = setTimeout(() => reject(new Error(`The team server did not print a setup code:\n${log}`)), 60_000);
    server.stdout!.on("data", (chunk: Buffer) => {
      log += chunk.toString();
      const found = /\b([A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4})\b/.exec(log);
      if (found) {
        clearTimeout(timer);
        resolve(found[1]!);
      }
    });
    server.on("exit", (exitCode) => reject(new Error(`The team server stopped (${exitCode}):\n${log}`)));
  });
  // The first Owner, made away from the browser, so the browser starts signed out.
  const api = await request.newContext();
  const made = await api.post(`${TEAM}/api/auth/setup`, { data: { code, name: "Ada Lovelace", email: "ada@example.com", password: PASSWORD } });
  expect(made.status(), await made.text()).toBe(201);
  await api.dispose();
  // The sample app's own address, when a round of its own runs it at another port.
  const owner = await request.newContext({ baseURL: TEAM });
  expect((await owner.post("/api/auth/sign-in", { data: { email: "ada@example.com", password: PASSWORD } })).status()).toBe(200);
  await allowTheApp(owner);
  await owner.dispose();
});

test.afterAll(async () => {
  server?.kill();
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  await admin.unsafe(`drop database if exists ${database} with (force)`);
  await admin.end({ timeout: 5 });
});

test("the widget signs in through the sign-in window, comments as its person, and signs out", async ({ page, context }) => {
  // Everything asked of ASKED, the sign-in window included, goes to the team server.
  await context.route(ASKED_PATTERN, async (route) => {
    const response = await route.fetch({ url: route.request().url().replace(ASKED, TEAM) });
    await route.fulfill({ response });
  });
  const errors = pageErrors(page);

  // Signed out: the widget says so, and pressing Comment opens the sign-in window.
  await page.goto(`${APP}/?pp=1`, { waitUntil: "domcontentloaded" });
  await appReady(page);
  await expect(widget(page, ".notice .notice-text")).toHaveText("Sign in to leave comments on this app.");
  const opening = context.waitForEvent("page");
  await widget(page, ".fold-button").click();
  const popup = await opening;

  // In the window: sign in first, then back to the sign-in page for this app.
  await expect(popup.getByRole("heading", { name: "Sign in to Pinpoint" })).toBeVisible();
  await popup.getByLabel("Email", { exact: true }).fill("ada@example.com");
  await popup.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await popup.getByRole("button", { name: "Sign in" }).click();
  await expect(popup.getByRole("heading", { name: "Sign in on an app" })).toBeVisible();
  await expect(popup.locator(".connect-facts")).toContainText(APP);
  await expect(popup.locator(".connect-facts")).toContainText("sample");
  const closed = popup.waitForEvent("close");
  await popup.getByRole("button", { name: "Sign in", exact: true }).click();
  await closed;

  // Signed in: a comment is saved as Ada, not as an agent.
  await expect(widget(page, ".notice .notice-text")).toHaveText("Signed in as Ada Lovelace");
  await widget(page, ".fold-button").click();
  await expect(widget(page, ".toolbar .button.main")).toHaveAttribute("aria-pressed", "true");
  await choose(page, page.getByRole("heading", { name: "Dashboard" }));
  await page.keyboard.press("Enter");
  const number = await send(page, "Signed in from the widget", { wholeScreen: false });
  const token = await page.evaluate(() => JSON.parse(localStorage.getItem("pp:sample:signin") ?? "null")?.token as string | undefined);
  const saved = await page.request.get(`${TEAM}/api/comments/${number}`, { headers: { Authorization: `Bearer ${token}`, Origin: APP } });
  expect(saved.status(), await saved.text()).toBe(200);
  expect((await saved.json()).author.name).toBe("Ada Lovelace");

  // A reload keeps the sign-in, and Pinpoint wakes without ?pp=1.
  await page.goto(APP, { waitUntil: "domcontentloaded" });
  await appReady(page);
  await expect(widget(page, ".fold-button")).toBeVisible();
  await expect(widget(page, ".notice")).toHaveCount(0);

  // Sign out from Help: the sign-in is gone from the browser and from the server.
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("pp:sample:signin") ?? "null")?.token as string | undefined);
  expect(kept).toMatch(/^ppw_/);
  await widget(page, ".fold-button").click();
  await widget(page, "button[aria-label='How to use Pinpoint']").click();
  await expect(widget(page, ".help-account")).toContainText("Signed in as Ada Lovelace");
  await widget(page, ".help-account button").click();
  await expect(widget(page, ".notice .notice-text")).toHaveText("Signed out of Pinpoint on this app.");
  expect(await page.evaluate(() => localStorage.getItem("pp:sample:signin"))).toBeNull();
  const after = await page.request.get(`${TEAM}/api/projects/sample`, { headers: { Authorization: `Bearer ${kept}`, Origin: APP } });
  expect(after.status()).toBe(401);

  // The only failed requests are the widget's own signed-out answers.
  expect(errors.filter((e) => !/status of 401/.test(e))).toEqual([]);
  // A read the widget starts as the test ends (who comments can be passed to) may still be on its
  // way through the route above; it is let go, not reported as a failure of the test.
  await context.unrouteAll({ behavior: "ignoreErrors" });
});
