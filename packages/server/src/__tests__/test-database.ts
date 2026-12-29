// A fresh, empty database for one test file, on Pinpoint's own Postgres (docker/, port 5434),
// with every migration run, so test files never see each other's data and can run side by side.
//
// Dropping one waits for Postgres to write everything to disk first. While every file runs at once
// that took 17 s, so a test that dropped its own database ran past its time limit. Within a full
// run, drop() only closes the connections; the run's end drops every database it made, when the
// machine is quiet (test-databases-setup.ts). Run any other way, drop() drops at once.
import crypto from "node:crypto";
import postgres from "postgres";
import { inject } from "vitest";
import { checkReachable, connect, migrateUp, type Connection } from "../db/connect";
import { postgresAccent } from "../store/sql-accent";
import { SqlStore } from "../store/sql-store";
import { ADMIN_URL, TEST_DATABASE_PREFIX } from "./test-databases-setup";

export type TestDatabase = { url: string; store: SqlStore; connection: Connection; drop: () => Promise<void> };

export async function freshDatabase(): Promise<TestDatabase> {
  await checkReachable(ADMIN_URL);
  const runId = inject("testRunId");
  const name = `${TEST_DATABASE_PREFIX}${runId ? `${runId}_` : ""}${crypto.randomBytes(6).toString("hex")}`;
  const admin = postgres(ADMIN_URL, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${name}`);
  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  // Ten at most: every test file holds a database at once, and a whole round stays under the
  // test server's hundred connections; past them a new one waits, and a test runs out of time.
  const connection = connect(url.toString(), 10);
  await migrateUp(connection.db);
  const store = new SqlStore(connection.db, postgresAccent, connection.close);
  return {
    url: url.toString(),
    store,
    connection,
    drop: async () => {
      await store.close();
      if (!runId) await admin.unsafe(`drop database if exists ${name} with (force)`);
      await admin.end({ timeout: 5 });
    },
  };
}
