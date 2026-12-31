// The whole flow in a real browser (design.md 20): the sample app, run with Pinpoint's readable ids
// (`npm run dev:pinpoint`), and the Pinpoint server with its database. Both are started here unless
// they already run, so the tests can be run beside a working session.
//
// One test at a time: the sample app's development server compiles pages on first use, and the
// computer this runs on has little memory to spare (8 GB).
//
// A round of its own: with PP_E2E_APP_PORT and PP_E2E_SERVER_PORT set to other ports, both are always
// started here, beside any working session and never reusing it: the server on a throwaway SQLite
// database with its own pictures folder, the sample app built into a folder of its own and told
// where that server is. The setup adds the app's address to the sample project (global-setup.ts).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const APP_PORT = Number(process.env.PP_E2E_APP_PORT ?? 3461);
const SERVER_PORT = Number(process.env.PP_E2E_SERVER_PORT ?? 3475);
export const APP = `http://localhost:${APP_PORT}`;
export const SERVER = `http://localhost:${SERVER_PORT}`;
export const OWN_ROUND = APP_PORT !== 3461 || SERVER_PORT !== 3475;
// The browser: Chrome unless PP_E2E_BROWSER names another (webkit for Safari, firefox).
const BROWSERS = { chromium: "Desktop Chrome", webkit: "Desktop Safari", firefox: "Desktop Firefox" } as const;
const BROWSER = (process.env.PP_E2E_BROWSER ?? "chromium") as keyof typeof BROWSERS;
if (!(BROWSER in BROWSERS)) throw new Error(`PP_E2E_BROWSER must be chromium, webkit or firefox, not "${BROWSER}"`);
// A fresh folder each round, named once and handed to the workers through the environment.
process.env.PP_E2E_OWN_DATA ??= path.join(os.tmpdir(), `pinpoint-e2e-${SERVER_PORT}-${Date.now()}`);
const OWN_DATA = process.env.PP_E2E_OWN_DATA;
if (OWN_ROUND) fs.mkdirSync(path.join(OWN_DATA, "pictures"), { recursive: true });

export default defineConfig({
  testDir: "tests",
  workers: 1,
  fullyParallel: false,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  retries: 0,
  reporter: [["list"]],
  use: {
    ...devices[BROWSERS[BROWSER]],
    viewport: { width: 1280, height: 800 },
    actionTimeout: 15_000,
    navigationTimeout: 60_000,
    trace: "retain-on-failure",
  },
  outputDir: "test-results",
  globalSetup: "./global-setup.ts",
  webServer: OWN_ROUND
    ? [
        {
          command: "node --import tsx src/main.ts",
          cwd: "../packages/server",
          url: `${SERVER}/health`,
          reuseExistingServer: false,
          timeout: 120_000,
          env: {
            PINPOINT_MODE: "local",
            PINPOINT_PORT: String(SERVER_PORT),
            PINPOINT_PUBLIC_URL: SERVER,
            PINPOINT_DATABASE_URL: `sqlite:${path.join(OWN_DATA, "pinpoint.db").replaceAll("\\", "/")}`,
            PINPOINT_PICTURE_DIR: path.join(OWN_DATA, "pictures"),
          },
        },
        {
          command: `npx pinpoint-build --dev next dev -p ${APP_PORT}`,
          cwd: "../apps/sample",
          url: APP,
          reuseExistingServer: false,
          timeout: 180_000,
          env: { NEXT_PUBLIC_PINPOINT_SERVER: SERVER, SAMPLE_DIST_DIR: ".next-own-e2e", NEXT_TELEMETRY_DISABLED: "1" },
        },
      ]
    : [
        {
          command: "npm run db:up && npm run server",
          cwd: "..",
          url: `${SERVER}/health`,
          reuseExistingServer: true,
          timeout: 120_000,
        },
        {
          command: "npm run dev:pinpoint -w @pinpointjs/sample",
          cwd: "..",
          url: APP,
          reuseExistingServer: true,
          timeout: 180_000,
        },
      ],
});
