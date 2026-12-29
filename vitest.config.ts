import { defineConfig } from "vitest/config";

// A round on a real hosted account (M3 step 15, D-138: npm run test:account <service>): every query
// crosses the internet, and the free plans allow few connections at once, so it runs two files at a
// time and gives each test and setup far longer.
const remote = process.env.PINPOINT_TEST_REMOTE === "1";

// One test run for the whole repo. Tests live in __tests__ beside the code (CLAUDE.md).
// npm test runs the build plugin's real Next build of the sample app on its own, after the rest:
// it takes every core for a minute, and quick tests beside it timed out. npm run test:quick
// leaves it out.
export default defineConfig({
  test: {
    include: ["packages/**/__tests__/**/*.test.ts", "packages/**/__tests__/**/*.test.tsx", "tools/**/__tests__/**/*.test.ts"],
    passWithNoTests: true,
    // The heavier tests (600 compiles, 24 transactions at once, bundling the widget) take 1 to
    // 2.5 s alone, and more than twice that while every file runs at once: past the 5 s default,
    // whichever of them happens to overlap. A wrong answer still fails at once; only slowness is
    // given room. SQL Server's round gets 60 s (D-132): each query there takes 4.5 to 19 ms on
    // Docker here, against 2.7 ms on Postgres, so 24 comments made at once wait in line up to 12 s
    // with every file running, and a busy machine pushed two such tests past 20 s.
    testTimeout: remote ? 180_000 : process.env.PINPOINT_TEST_STORE === "mssql" ? 60_000 : 20_000,
    // Setup hooks have their own limit (10 s by default). The server's tests build a fresh database
    // in theirs: 2.8 s for the whole file alone, 15 s inside the full run, so on a busy run the
    // setup passed 10 s and all 18 of its tests were skipped. MySQL makes tables one at a time for
    // the whole server: 1.1 s for one test database alone, but 20 files making theirs at once queue
    // behind each other, and the last waited past 20 s (D-128). Its round gets 120 s for setup, and
    // so does TiDB's, whose test databases take turns being made the same way (D-129): with 21 files
    // and the test that brings eight more databases up to date at once, the last waited past 60 s.
    hookTimeout: remote ? 300_000 : ["mysql", "tidb", "mssql", "mongodb"].includes(process.env.PINPOINT_TEST_STORE ?? "") ? 120_000 : 20_000,
    // TiDB's round runs four files at a time. Its test copy is held to 768 MB, as Docker's machine
    // here is small (docker/docker-compose.yml), and with every file at once TiDB passed its own
    // memory ceiling and cancelled queries (D-129). Its lock waits are tested on their own
    // (db/__tests__/named-lock.test.ts).
    ...(remote ? { maxWorkers: 2, minWorkers: 1 } : process.env.PINPOINT_TEST_STORE === "tidb" ? { maxWorkers: 4, minWorkers: 1 } : {}),
    // Gives the run an id for its test databases and drops them all once it ends: dropping one
    // while every file runs took 17 s (packages/server/src/__tests__/test-databases-setup.ts).
    globalSetup: ["packages/server/src/__tests__/test-databases-setup.ts"],
    // Screen tests wait up to 5 s for a page to show, not 1 s (the file says why).
    setupFiles: ["packages/inbox/src/__tests__/wait-longer.ts"],
  },
});
