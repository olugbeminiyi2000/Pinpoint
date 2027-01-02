import { defineConfig } from "vitest/config";

const remote = process.env.PINPOINT_TEST_REMOTE === "1";

export default defineConfig({
  test: {
    include: ["packages/**/__tests__/**/*.test.ts", "packages/**/__tests__/**/*.test.tsx", "tools/**/__tests__/**/*.test.ts"],
    passWithNoTests: true,
    testTimeout: remote ? 180_000 : process.env.PINPOINT_TEST_STORE === "mssql" ? 60_000 : 20_000,
    hookTimeout: remote ? 300_000 : ["mysql", "tidb", "mssql", "mongodb"].includes(process.env.PINPOINT_TEST_STORE ?? "") ? 120_000 : 20_000,
    ...(remote ? { maxWorkers: 2, minWorkers: 1 } : process.env.PINPOINT_TEST_STORE === "tidb" ? { maxWorkers: 4, minWorkers: 1 } : {}),
    globalSetup: ["packages/server/src/__tests__/test-databases-setup.ts"],
    setupFiles: ["packages/inbox/src/__tests__/wait-longer.ts"],
  },
});
