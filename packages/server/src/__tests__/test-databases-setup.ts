// Runs once around a whole test run (vitest.config.ts globalSetup). Gives the run an id that every
// test database it makes carries in its name (test-database.ts), and drops them all at the end,
// one after another, when no test is running and dropping is quick again (0.1 s each).
//
// It also drops test databases that a stopped or crashed run left behind: those nothing is
// connected to. A database another run is using right now always has a connection open.
import crypto from "node:crypto";
import postgres from "postgres";
import type { TestProject } from "vitest/node";

export const ADMIN_URL = process.env.PINPOINT_TEST_DATABASE_URL ?? "postgres://pinpoint:pinpoint@127.0.0.1:5434/pinpoint";
export const TEST_DATABASE_PREFIX = "pinpoint_test_";

declare module "vitest" {
  export interface ProvidedContext {
    testRunId: string;
  }
}

let runId = "";

export async function setup(project: TestProject): Promise<void> {
  runId = crypto.randomBytes(4).toString("hex");
  project.provide("testRunId", runId);
  await dropWhere(
    `datname like '${TEST_DATABASE_PREFIX}%' and not exists (select 1 from pg_stat_activity a where a.datname = d.datname)`,
  );
}

export async function teardown(): Promise<void> {
  await dropWhere(`datname like '${TEST_DATABASE_PREFIX}${runId}\\_%'`);
}

async function dropWhere(condition: string): Promise<void> {
  const admin = postgres(ADMIN_URL, { max: 1, connect_timeout: 5, onnotice: () => {} });
  try {
    const rows = await admin.unsafe<{ datname: string }[]>(`select datname from pg_database d where ${condition}`);
    for (const { datname } of rows) await admin.unsafe(`drop database if exists "${datname}" with (force)`);
  } catch {
    // No database running: the tests that need one say so themselves (checkReachable).
  } finally {
    await admin.end({ timeout: 5 });
  }
}
