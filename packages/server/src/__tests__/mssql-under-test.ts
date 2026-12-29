// The SQL Server store under test (D-131): a fresh database per test file on Pinpoint's own SQL
// Server (docker/, port 1434, started with `npm run db:mssql:up`), and the situations no route
// makes, written in SQL Server's SQL. The only test code besides the other *-under-test.ts files and
// test-database.ts that speaks to a database.
//
// Each test database reads without waiting for changes still going on (READ_COMMITTED_SNAPSHOT), as
// the start check asks of every SQL Server database (store/start-check.ts, readsDoNotWait).
import crypto from "node:crypto";
import type { CommentStatus } from "@pinpointjs/shared";
import { sql } from "kysely";
import { inject } from "vitest";
import { migrateUp } from "../db/connect";
import { connectMssql } from "../db/mssql";
import { mssqlAccent } from "../store/sql-accent";
import { SqlStore } from "../store/sql-store";
import type { Arrange, StoreUnderTest } from "./store-under-test";
import { TEST_DATABASE_PREFIX } from "./test-databases-setup";

export const MSSQL_ADMIN_URL = process.env.PINPOINT_TEST_MSSQL_URL ?? "mssql://sa:Pinpoint-test-1@127.0.0.1:1434/master";

const NOW = sql`sysutcdatetime()`;

export async function mssqlUnderTest(): Promise<StoreUnderTest> {
  const runId = inject("testRunId");
  const name = `${TEST_DATABASE_PREFIX}${runId ? `${runId}_` : ""}${crypto.randomBytes(6).toString("hex")}`;
  const admin = connectMssql(MSSQL_ADMIN_URL, 1);
  try {
    await sql`select 1`.execute(admin.db);
  } catch (error) {
    await admin.close();
    throw new Error(`Pinpoint: cannot reach the tests' SQL Server at ${new URL(MSSQL_ADMIN_URL).host} (${(error as Error).message}). Start it with "npm run db:mssql:up".`);
  }
  await sql`create database ${sql.id(name)}`.execute(admin.db);
  await sql`alter database ${sql.id(name)} set read_committed_snapshot on`.execute(admin.db);
  // For tests only, as MySQL's test copy (docker/docker-compose.yml): a commit does not wait for its
  // change to reach the disk, which on Docker's disk here took 11 ms each (D-131). A crash may lose
  // the last moments of test data, which the tests make again anyway.
  await sql`alter database ${sql.id(name)} set delayed_durability = forced`.execute(admin.db);
  const url = new URL(MSSQL_ADMIN_URL);
  url.pathname = `/${name}`;
  const connection = connectMssql(url.toString(), 20);
  await migrateUp(connection.db, "mssql");
  const store = new SqlStore(connection.db, mssqlAccent, connection.close);
  const db = connection.db;
  const projectId = (key: string) => sql`(select id from project where [key] = ${key})`;

  const arrange: Arrange = {
    async keyHash(keyId) {
      const { rows } = await sql<{ token_hash: string }>`select token_hash from access_key where id = ${keyId}`.execute(db);
      return rows[0]!.token_hash;
    },
    async widgetTokens(personId) {
      return (await sql<{ token_hash: string; origin: string }>`select token_hash, origin from widget_token where person_id = ${personId}`.execute(db)).rows;
    },
    async sessionHashes() {
      return (await sql<{ token_hash: string }>`select token_hash from session`.execute(db)).rows.map((r) => r.token_hash);
    },
    async setPasswordHash(email, hash) {
      await sql`update person set password_hash = ${hash} where email = ${email}`.execute(db);
    },
    async expireSession(tokenHash) {
      await sql`update session set expires_at = dateadd(second, -1, ${NOW}) where token_hash = ${tokenHash}`.execute(db);
    },
    async expireInvite(tokenHash) {
      await sql`update invite set expires_at = dateadd(second, -1, ${NOW}) where token_hash = ${tokenHash}`.execute(db);
    },
    async turnOffPerson(personId) {
      await sql`update person set disabled_at = ${NOW} where id = ${personId}`.execute(db);
    },
    async unmakeOwner(personId) {
      await sql`update person set owner = 0 where id = ${personId}`.execute(db);
    },
    async dropMembership(personId) {
      await sql`delete from membership where person_id = ${personId}`.execute(db);
    },
    async keyUsedAgo(keyId, minutes) {
      await sql`update access_key set last_used_at = dateadd(minute, -${minutes}, ${NOW}) where id = ${keyId}`.execute(db);
    },
    async forgetKeyRole(keyId) {
      await sql`update access_key set role_id = null where id = ${keyId}`.execute(db);
    },
    async deleteRoles(projectKey, roleKey) {
      // A key lets go of a deleted role by itself elsewhere; SQL Server leaves it to whoever deletes
      // (migrations/mssql/0000_init.sql).
      const roles = roleKey === undefined ? sql`select id from role where project_id = ${projectId(projectKey)}` : sql`select id from role where [key] = ${roleKey} and project_id = ${projectId(projectKey)}`;
      await sql`update access_key set role_id = null where role_id in (${roles})`.execute(db);
      await sql`delete from role where id in (${roles})`.execute(db);
    },
    async forgetPageGroups(projectKey) {
      await sql`update comment set page_group = '' where project_id = ${projectId(projectKey)}`.execute(db);
    },
    async forgetSearchWords(projectKey) {
      await sql`delete from comment_word where project_id = ${projectId(projectKey)}`.execute(db);
    },
    async setStatus(projectKey, number, status: CommentStatus) {
      await sql`update comment set status = ${status} where number = ${number} and project_id = ${projectId(projectKey)}`.execute(db);
    },
    async holdComment(projectKey, number) {
      // Another connection takes the comment's row lock and keeps it until released. It finds the
      // comment by its id: SQL Server locks what a read went through, and a read by project and
      // number can be answered from that side index alone, locking only its entry there, which a
      // change finding the comment by its id never meets (D-131).
      let letGo!: () => void;
      const until = new Promise<void>((done) => (letGo = done));
      let holding!: () => void;
      const held = new Promise<void>((done) => (holding = done));
      const holder = db.connection().execute((one) =>
        one.transaction().execute(async (tx) => {
          const { rows } = await sql<{ id: string }>`select comment.id from comment join project on project.id = comment.project_id where project.[key] = ${projectKey} and comment.number = ${number}`.execute(tx);
          await sql`select id from comment with (updlock, rowlock) where id = ${rows[0]!.id}`.execute(tx);
          holding();
          await until;
        }),
      );
      await held;
      return {
        async waiting(count) {
          for (let waited = 0; ; waited += 50) {
            // The sessions in this database waiting for a lock someone else holds.
            const { rows } = await sql<{ n: number }>`select count(distinct request_session_id) as n from sys.dm_tran_locks where request_status = 'WAIT' and resource_database_id = db_id(${name})`.execute(admin.db);
            if (Number(rows[0]!.n) >= count) return;
            if (waited > 10_000) throw new Error(`${count} changes never all waited on the comment`);
            await new Promise((done) => setTimeout(done, 50));
          }
        },
        async release() {
          letGo();
          await holder;
        },
      };
    },
    async warmUp(calls) {
      await Promise.all(Array.from({ length: calls }, () => sql`waitfor delay '00:00:00.050'`.execute(db)));
    },
  };

  return {
    kind: "mssql",
    store,
    arrange,
    drop: async () => {
      await store.close();
      // Each test file drops its own; any connection still open is sent away first.
      await sql`alter database ${sql.id(name)} set single_user with rollback immediate`.execute(admin.db);
      await sql`drop database if exists ${sql.id(name)}`.execute(admin.db);
      await admin.close();
    },
  };
}
