// The MySQL store under test (D-128): a fresh database per test file on Pinpoint's own MySQL
// (docker/, port 3307, started with `npm run db:mysql:up`), and the situations no route makes,
// written in MySQL's SQL. The only test code besides postgres-under-test.ts, test-database.ts and
// sqlite-under-test.ts that speaks to a database.
//
// The same store on TiDB (D-129), the look-alike that speaks MySQL's language with an engine of its
// own: its round runs on TiDB v8.5.3, the version TiDB Cloud Starter runs (port 4001, `npm run
// db:tidb:up`). Only how waiting changes are counted differs: TiDB keeps its own list of them.
import crypto from "node:crypto";
import type { CommentStatus } from "@pinpointjs/shared";
import { sql } from "kysely";
import { inject } from "vitest";
import { migrateUp } from "../db/connect";
import { connectMysql } from "../db/mysql";
import { mysqlAccent } from "../store/sql-accent";
import { SqlStore } from "../store/sql-store";
import type { Arrange, StoreUnderTest } from "./store-under-test";
import { TEST_DATABASE_PREFIX } from "./test-databases-setup";

export const MYSQL_ADMIN_URL = process.env.PINPOINT_TEST_MYSQL_URL ?? "mysql://root:pinpoint@127.0.0.1:3307/mysql";
export const TIDB_ADMIN_URL = process.env.PINPOINT_TEST_TIDB_URL ?? "mysql://root@127.0.0.1:4001/mysql";
const ADMIN_URL = { mysql: MYSQL_ADMIN_URL, tidb: TIDB_ADMIN_URL };
const NAME = { mysql: "MySQL", tidb: "TiDB" };

const NOW = sql`utc_timestamp(3)`;

export async function mysqlUnderTest(kind: "mysql" | "tidb" = "mysql"): Promise<StoreUnderTest> {
  const runId = inject("testRunId");
  const name = `${TEST_DATABASE_PREFIX}${runId ? `${runId}_` : ""}${crypto.randomBytes(6).toString("hex")}`;
  const admin = connectMysql(ADMIN_URL[kind], 1);
  try {
    await sql`select 1`.execute(admin.db);
  } catch (error) {
    await admin.close();
    throw new Error(`Pinpoint: cannot reach the tests' ${NAME[kind]} at ${new URL(ADMIN_URL[kind]).host} (${(error as Error).message}). Start it with "npm run db:${kind}:up".`);
  }
  await sql`create database ${sql.id(name)} character set utf8mb4 collate utf8mb4_bin`.execute(admin.db);
  const url = new URL(ADMIN_URL[kind]);
  url.pathname = `/${name}`;
  const connection = connectMysql(url.toString(), 20);
  await migrateUp(connection.db, "mysql");
  const store = new SqlStore(connection.db, mysqlAccent, connection.close);
  const db = connection.db;
  const projectId = (key: string) => sql`(select id from project where \`key\` = ${key})`;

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
      await sql`update session set expires_at = ${NOW} - interval 1 second where token_hash = ${tokenHash}`.execute(db);
    },
    async expireInvite(tokenHash) {
      await sql`update invite set expires_at = ${NOW} - interval 1 second where token_hash = ${tokenHash}`.execute(db);
    },
    async turnOffPerson(personId) {
      await sql`update person set disabled_at = ${NOW} where id = ${personId}`.execute(db);
    },
    async unmakeOwner(personId) {
      await sql`update person set owner = false where id = ${personId}`.execute(db);
    },
    async dropMembership(personId) {
      await sql`delete from membership where person_id = ${personId}`.execute(db);
    },
    async keyUsedAgo(keyId, minutes) {
      await sql`update access_key set last_used_at = ${NOW} - interval ${minutes} minute where id = ${keyId}`.execute(db);
    },
    async forgetKeyRole(keyId) {
      await sql`update access_key set role_id = null where id = ${keyId}`.execute(db);
    },
    async deleteRoles(projectKey, roleKey) {
      // MySQL will not read the table it deletes from inside the same statement, so the id first.
      const { rows } = await sql<{ id: string }>`select id from project where \`key\` = ${projectKey}`.execute(db);
      if (roleKey === undefined) await sql`delete from role where project_id = ${rows[0]!.id}`.execute(db);
      else await sql`delete from role where \`key\` = ${roleKey} and project_id = ${rows[0]!.id}`.execute(db);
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
      // Another connection takes the comment's row lock and keeps it until released. The tables go
      // by their own names: TiDB reads a short name after "for update of" as a table's.
      let letGo!: () => void;
      const until = new Promise<void>((done) => (letGo = done));
      let holding!: () => void;
      const held = new Promise<void>((done) => (holding = done));
      const holder = db.connection().execute((one) =>
        one.transaction().execute(async (tx) => {
          await sql`select comment.id from comment join project on project.id = comment.project_id where project.\`key\` = ${projectKey} and comment.number = ${number} for update of comment`.execute(tx);
          holding();
          await until;
        }),
      );
      await held;
      return {
        async waiting(count) {
          for (let waited = 0; ; waited += 50) {
            // The transactions of this database waiting for a row lock someone else holds.
            const { rows } = await sql<{ n: number }>`${kind === "mysql" ? lockWaitsOnMysql(name) : lockWaitsOnTidb(name)}`.execute(admin.db);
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
      await Promise.all(Array.from({ length: calls }, () => sql`select sleep(0.05)`.execute(db)));
    },
  };

  return {
    kind,
    store,
    arrange,
    drop: async () => {
      await store.close();
      // Dropping is quick on MySQL, so each test file drops its own.
      await sql`drop database if exists ${sql.id(name)}`.execute(admin.db);
      await admin.close();
    },
  };
}

// How many transactions in the database wait for a row lock someone else holds, as each counts it.
// TiDB's transaction ids pass 2^53, so they are counted inside the database, never read.
const lockWaitsOnMysql = (database: string) => sql`
  select count(distinct w.REQUESTING_ENGINE_TRANSACTION_ID) as n
  from performance_schema.data_lock_waits w
  join performance_schema.data_locks l on l.ENGINE_LOCK_ID = w.REQUESTING_ENGINE_LOCK_ID
  where l.OBJECT_SCHEMA = ${database}`;
const lockWaitsOnTidb = (database: string) => sql`
  select count(distinct TRX_ID) as n
  from information_schema.data_lock_waits
  where json_unquote(json_extract(KEY_INFO, '$.db_name')) = ${database}`;
