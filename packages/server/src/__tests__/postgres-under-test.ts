// The Postgres store under test (D-124): a fresh database per test file (test-database.ts), and the
// situations no route makes, written in SQL. The only test code besides test-database.ts that
// speaks to Postgres itself.
import type { CommentStatus } from "@pinpointjs/shared";
import { sql as kyselySql } from "kysely";
import postgres from "postgres";
import type { Arrange, StoreUnderTest } from "./store-under-test";
import { freshDatabase } from "./test-database";

export async function postgresUnderTest(): Promise<StoreUnderTest> {
  const db = await freshDatabase();
  const sql = postgres(db.url, { max: 4, onnotice: () => {} });
  const projectId = (key: string) => sql`(select id from project where key = ${key})`;

  const arrange: Arrange = {
    async keyHash(keyId) {
      const [row] = await sql<{ token_hash: string }[]>`select token_hash from access_key where id = ${keyId}`;
      return row!.token_hash;
    },
    async widgetTokens(personId) {
      return [...(await sql<{ token_hash: string; origin: string }[]>`select token_hash, origin from widget_token where person_id = ${personId}`)];
    },
    async sessionHashes() {
      return (await sql<{ token_hash: string }[]>`select token_hash from session`).map((r) => r.token_hash);
    },
    async setPasswordHash(email, hash) {
      await sql`update person set password_hash = ${hash} where email = ${email}`;
    },
    async expireSession(tokenHash) {
      await sql`update session set expires_at = now() - interval '1 second' where token_hash = ${tokenHash}`;
    },
    async expireInvite(tokenHash) {
      await sql`update invite set expires_at = now() - interval '1 second' where token_hash = ${tokenHash}`;
    },
    async turnOffPerson(personId) {
      await sql`update person set disabled_at = now() where id = ${personId}`;
    },
    async unmakeOwner(personId) {
      await sql`update person set owner = false where id = ${personId}`;
    },
    async dropMembership(personId) {
      await sql`delete from membership where person_id = ${personId}`;
    },
    async keyUsedAgo(keyId, minutes) {
      await sql`update access_key set last_used_at = now() - make_interval(mins => ${minutes}) where id = ${keyId}`;
    },
    async forgetKeyRole(keyId) {
      await sql`update access_key set role_id = null where id = ${keyId}`;
    },
    async deleteRoles(projectKey, roleKey) {
      if (roleKey === undefined) await sql`delete from role where project_id = ${projectId(projectKey)}`;
      else await sql`delete from role where key = ${roleKey} and project_id = ${projectId(projectKey)}`;
    },
    async forgetPageGroups(projectKey) {
      await sql`update comment set page_group = '' where project_id = ${projectId(projectKey)}`;
    },
    async forgetSearchWords(projectKey) {
      await sql`delete from comment_word where project_id = ${projectId(projectKey)}`;
    },
    async setStatus(projectKey, number, status: CommentStatus) {
      await sql`update comment set status = ${status} where number = ${number} and project_id = ${projectId(projectKey)}`;
    },
    async holdComment(projectKey, number) {
      // Another connection takes the comment's row lock and keeps it until released.
      const other = postgres(db.url, { max: 2, onnotice: () => {} });
      let letGo!: () => void;
      const until = new Promise<void>((done) => (letGo = done));
      let holding!: () => void;
      const held = new Promise<void>((done) => (holding = done));
      const holder = other.begin(async (tx) => {
        await tx`select c.id from comment c join project p on p.id = c.project_id where p.key = ${projectKey} and c.number = ${number} for update of c`;
        holding();
        await until;
      });
      await held;
      return {
        async waiting(count) {
          for (let waited = 0; ; waited += 50) {
            const [row] = await other<{ n: number }[]>`select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'`;
            if (row!.n >= count) return;
            if (waited > 10_000) throw new Error(`${count} changes never all waited on the comment`);
            await new Promise((done) => setTimeout(done, 50));
          }
        },
        async release() {
          letGo();
          await holder;
          await other.end({ timeout: 5 });
        },
      };
    },
    async warmUp(calls) {
      await Promise.all(Array.from({ length: calls }, () => kyselySql`select pg_sleep(0.05)`.execute(db.connection.db)));
    },
  };

  return {
    kind: "postgres",
    store: db.store,
    arrange,
    drop: async () => {
      await sql.end({ timeout: 5 });
      await db.drop();
    },
  };
}
