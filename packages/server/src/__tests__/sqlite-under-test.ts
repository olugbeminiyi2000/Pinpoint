// The SQLite store under test (D-126): a fresh database file per test file, in this computer's
// temporary folder, and the situations no route makes, written in SQLite's SQL. They go through the
// store's own connection, which does one thing at a time, so they never meet the store half-way
// through a change. The only test code besides postgres-under-test.ts that speaks to a database.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { CommentStatus } from "@pinpointjs/shared";
import { sql } from "kysely";
import { migrateUp } from "../db/connect";
import { connectSqlite } from "../db/sqlite";
import { sqliteAccent } from "../store/sql-accent";
import { SqlStore } from "../store/sql-store";
import type { Arrange, StoreUnderTest } from "./store-under-test";

const NOW = sql.raw(`strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`);

export async function sqliteUnderTest(): Promise<StoreUnderTest> {
  const file = path.join(os.tmpdir(), `pinpoint-test-${crypto.randomBytes(6).toString("hex")}.db`);
  const connection = connectSqlite(file);
  await migrateUp(connection.db, "sqlite");
  const store = new SqlStore(connection.db, sqliteAccent, connection.close);
  const db = connection.db;
  const projectId = (key: string) => sql`(select id from project where key = ${key})`;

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
      await sql`update session set expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 second') where token_hash = ${tokenHash}`.execute(db);
    },
    async expireInvite(tokenHash) {
      await sql`update invite set expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 second') where token_hash = ${tokenHash}`.execute(db);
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
      await sql`update access_key set last_used_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ${`-${minutes} minutes`}) where id = ${keyId}`.execute(db);
    },
    async forgetKeyRole(keyId) {
      await sql`update access_key set role_id = null where id = ${keyId}`.execute(db);
    },
    async deleteRoles(projectKey, roleKey) {
      if (roleKey === undefined) await sql`delete from role where project_id = ${projectId(projectKey)}`.execute(db);
      else await sql`delete from role where key = ${roleKey} and project_id = ${projectId(projectKey)}`.execute(db);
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
      // SQLite has no lock on one row: the store's one connection is held instead, in a
      // transaction that has read the comment, so every change arriving now waits for it.
      let letGo!: () => void;
      const until = new Promise<void>((done) => (letGo = done));
      let holding!: () => void;
      const held = new Promise<void>((done) => (holding = done));
      const holder = db.transaction().execute(async (tx) => {
        await sql`select c.id from comment c join project p on p.id = c.project_id where p.key = ${projectKey} and c.number = ${number}`.execute(tx);
        holding();
        await until;
      });
      await held;
      return {
        async waiting(count) {
          for (let waited = 0; ; waited += 50) {
            if (connection.waiting() >= count) return;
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
    async warmUp() {
      // One connection, opened with the store: nothing to open in advance.
    },
  };

  return {
    kind: "sqlite",
    store,
    arrange,
    drop: async () => {
      await store.close();
      for (const end of ["", "-wal", "-shm"]) fs.rmSync(`${file}${end}`, { force: true });
    },
  };
}
