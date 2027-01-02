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
  const api = await request.newContext();
  const made = await api.post(`${TEAM}/api/auth/setup`, { data: { code, name: "Ada Lovelace", email: "ada@example.com", password: PASSWORD } });
  expect(made.status(), await made.text()).toBe(201);
  await api.dispose();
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
  await context.route(ASKED_PATTERN, async (route) => {
    const response = await route.fetch({ url: route.request().url().replace(ASKED, TEAM) });
    await route.fulfill({ response });
  });
  const errors = pageErrors(page);

  await page.goto(`${APP}/?pp=1`, { waitUntil: "domcontentloaded" });
  await appReady(page);
  await expect(widget(page, ".notice .notice-text")).toHaveText("Sign in to leave comments on this app.");
  const opening = context.waitForEvent("page");
  await widget(page, ".fold-button").click();
  const popup = await opening;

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

  await page.goto(APP, { waitUntil: "domcontentloaded" });
  await appReady(page);
  await expect(widget(page, ".fold-button")).toBeVisible();
  await expect(widget(page, ".notice")).toHaveCount(0);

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

  expect(errors.filter((e) => !/status of 401/.test(e))).toEqual([]);
  await context.unrouteAll({ behavior: "ignoreErrors" });
});
