// Signing in on a team server, in a real browser (design.md 21, M3 step 1; D-093): the first Owner
// set up with the code from the server's log, signing out and in, a saved page sending a signed-out
// person to sign in and back, and the cookie no script can read. The test starts its own server in
// team mode on a throwaway database, so the working server and its data are not touched.
//
// It also fails on any error the browser reports, other than the refusals it asks for: the inbox's
// pages run under a strict content policy, and anything the policy blocks (a font written into the
// CSS, a style tag) shows up here.
import { spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import postgres from "postgres";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ADMIN_URL = process.env.PINPOINT_TEST_DATABASE_URL ?? "postgres://pinpoint:pinpoint@127.0.0.1:5434/pinpoint";
const PORT = 3478;
const BASE = `http://localhost:${PORT}`;
const PASSWORD = "correct horse battery";

let server: ChildProcess;
let database: string;
let code = "";

test.beforeAll(async () => {
  database = `pinpoint_e2e_${crypto.randomBytes(5).toString("hex")}`;
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${database}`);
  await admin.end({ timeout: 5 });
  const url = new URL(ADMIN_URL);
  url.pathname = `/${database}`;
  server = spawn(process.execPath, ["--import", "tsx", "src/main.ts"], {
    cwd: path.join(ROOT, "packages", "server"),
    env: { ...process.env, PINPOINT_MODE: "team", PINPOINT_PORT: String(PORT), PINPOINT_PUBLIC_URL: BASE, PINPOINT_DATABASE_URL: url.toString() },
    stdio: ["ignore", "pipe", "inherit"],
  });
  // The setup code is printed in the server's log once it listens.
  code = await new Promise<string>((resolve, reject) => {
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
});

test.afterAll(async () => {
  server?.kill();
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  await admin.unsafe(`drop database if exists ${database} with (force)`);
  await admin.end({ timeout: 5 });
});

test("the first Owner sets up, signs out and in, and a saved page asks to sign in first", async ({ page, context }) => {
  const problems: string[] = [];
  // WebKit words a read cut short by leaving the page as "access control checks", and reports it as a
  // page error though the inbox catches it; on the inbox's own address no such check can apply, so
  // only that is let pass.
  const leftBehind = (text: string) => text.includes(`localhost:${PORT}/`) && text.endsWith("due to access control checks.");
  page.on("pageerror", (error) => {
    if (!leftBehind(error.message)) problems.push(error.message);
  });
  page.on("console", (message) => {
    // The two refusals this test asks for are the only failed requests allowed.
    if (message.type() === "error" && !/status of (400|401)/.test(message.text()) && !leftBehind(message.text())) problems.push(message.text());
  });

  // A fresh server shows setup, whatever address is opened.
  await page.goto(`${BASE}/inbox`);
  await expect(page.getByRole("heading", { name: "Set up Pinpoint" })).toBeVisible();
  await expect(page).toHaveURL(`${BASE}/inbox/setup`);

  await page.getByLabel("Setup code", { exact: true }).fill("AAAA-BBBB-CCCC");
  await page.getByLabel("Your name", { exact: true }).fill("Ada Lovelace");
  await page.getByLabel("Email", { exact: true }).fill("ada@example.com");
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Set up and sign in" }).click();
  await expect(page.getByRole("alert")).toContainText("not the one in the server's log");

  await page.getByLabel("Setup code", { exact: true }).fill(code.toLowerCase());
  const setUp = page.waitForResponse((r) => r.url().endsWith("/api/auth/setup") && r.status() === 201);
  await page.getByRole("button", { name: "Set up and sign in" }).click();
  const sessionHeader = (await (await setUp).headerValue("set-cookie")) ?? "";
  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Fernleaf Goods (sample app)" })).toBeVisible();

  // The session cookie is kept from every script on the page.
  const cookie = (await context.cookies()).find((c) => c.name === "pinpoint_session");
  expect(cookie).toMatchObject({ httpOnly: true });
  // SameSite from the server's own header: WebKit on Windows lists every cookie as SameSite=None.
  expect(sessionHeader).toMatch(/pinpoint_session=[^;]+;.*SameSite=Lax/i);
  expect(await page.evaluate(() => document.cookie)).not.toContain("pinpoint_session");

  // Out, then a wrong password, then in.
  await page.getByRole("button", { name: "Ada Lovelace: account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in to Pinpoint" })).toBeVisible();
  await page.getByLabel("Email", { exact: true }).fill("ada@example.com");
  await page.getByLabel("Password", { exact: true }).fill("not the password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("The email or password is not right.");

  // A saved page sends a signed-out person to sign in, and back to it after.
  await page.goto(`${BASE}/saved/sample`);
  await expect(page).toHaveURL(`${BASE}/inbox/sign-in?next=%2Fsaved%2Fsample`);
  await page.getByLabel("Email", { exact: true }).fill("ada@example.com");
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`${BASE}/saved/sample`);
  await expect(page.getByRole("heading", { name: "Saved comments" })).toBeVisible();

  // Setup is gone once someone is set up.
  await page.goto(`${BASE}/inbox/setup`);
  await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();

  expect(problems, problems.join("\n")).toEqual([]);
});
