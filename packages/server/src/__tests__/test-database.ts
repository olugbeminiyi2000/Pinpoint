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
