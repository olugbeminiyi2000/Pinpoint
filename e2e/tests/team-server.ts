import { spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, request, type BrowserContext, type Page } from "@playwright/test";
import postgres from "postgres";
import { allowTheApp } from "./allow-app";
import { APP, SERVER, appReady, widget } from "./pinpoint";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ADMIN_URL = process.env.PINPOINT_TEST_DATABASE_URL ?? "postgres://pinpoint:pinpoint@127.0.0.1:5434/pinpoint";

export const ASKED = SERVER;
export const ASKED_PATTERN = new RegExp(`^${ASKED.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}/`);
export const PASSWORD = "correct horse battery";
export const OWNER = { name: "Ada Lovelace", email: "ada@example.com" };

export type TeamServer = { url: string; stop: () => Promise<void> };

export async function startTeamServer(port: number, more: Record<string, string> = {}): Promise<TeamServer> {
  const database = `pinpoint_e2e_${crypto.randomBytes(5).toString("hex")}`;
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${database}`);
  await admin.end({ timeout: 5 });
  const address = new URL(ADMIN_URL);
  address.pathname = `/${database}`;
  const url = `http://localhost:${port}`;
  const server: ChildProcess = spawn(process.execPath, ["--import", "tsx", "src/main.ts"], {
    cwd: path.join(ROOT, "packages", "server"),
    env: { ...process.env, PINPOINT_MODE: "team", PINPOINT_PORT: String(port), PINPOINT_PUBLIC_URL: ASKED, PINPOINT_DATABASE_URL: address.toString(), ...more },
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
  const made = await api.post(`${url}/api/auth/setup`, { data: { code, ...OWNER, password: PASSWORD } });
  expect(made.status(), await made.text()).toBe(201);
  await api.dispose();
  const owner = await request.newContext({ baseURL: url });
  expect((await owner.post("/api/auth/sign-in", { data: { email: OWNER.email, password: PASSWORD } })).status()).toBe(200);
  await allowTheApp(owner);
  await owner.dispose();
  return {
    url,
    stop: async () => {
      server.kill();
      const cleanup = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
      await cleanup.unsafe(`drop database if exists ${database} with (force)`);
      await cleanup.end({ timeout: 5 });
    },
  };
}

export const PICTURES_NOT_ROUTED_IN_WEBKIT = "WebKit's request interception drops a picture's body; checked without it in comment.spec.ts";

export async function routeToTeam(context: BrowserContext, team: TeamServer): Promise<void> {
  await context.route(ASKED_PATTERN, async (route) => {
    const response = await route.fetch({ url: route.request().url().replace(ASKED, team.url) });
    await route.fulfill({ response });
  });
}

export async function signInWidget(page: Page, context: BrowserContext, app = APP): Promise<void> {
  await page.goto(`${app}/?pp=1`, { waitUntil: "domcontentloaded" });
  await appReady(page);
  await expect(widget(page, ".notice .notice-text")).toHaveText("Sign in to leave comments on this app.");
  const opening = context.waitForEvent("page");
  await widget(page, ".fold-button").click();
  const popup = await opening;
  await expect(popup.getByRole("heading", { name: "Sign in to Pinpoint" })).toBeVisible();
  await popup.getByLabel("Email", { exact: true }).fill(OWNER.email);
  await popup.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await popup.getByRole("button", { name: "Sign in" }).click();
  await expect(popup.getByRole("heading", { name: "Sign in on an app" })).toBeVisible();
  const closed = popup.waitForEvent("close");
  await popup.getByRole("button", { name: "Sign in", exact: true }).click();
  await closed;
  await expect(widget(page, ".notice .notice-text")).toHaveText(`Signed in as ${OWNER.name}`);
}
