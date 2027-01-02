import { defineConfig, devices } from "@playwright/test";

export const SERVER = "http://localhost:" + (process.env.PP_STANDALONE_SERVER_PORT ?? 3495);
export const SITE = "http://localhost:" + (process.env.PP_STANDALONE_SITE_PORT ?? 3496);

export default defineConfig({
  testDir: "standalone",
  testMatch: "*.spec.ts",
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: "list",
  use: { ...devices["Desktop Chrome"], trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }, { name: "webkit", use: { browserName: "webkit" } }],
  outputDir: "test-results/standalone",
  webServer: {
    command: "node --import tsx standalone/server.ts",
    cwd: ".",
    url: SERVER + "/health",
    reuseExistingServer: false,
    timeout: 60_000,
    env: { PP_STANDALONE_SERVER: SERVER, PP_STANDALONE_SITE: SITE },
  },
});
