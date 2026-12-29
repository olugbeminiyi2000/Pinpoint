// MySQL's named lock (D-129), on the tests' MySQL and TiDB: Pinpoint holds it while the first Owner
// is made and while a database is brought up to date. MySQL makes everyone asking wait in line;
// TiDB turns away some of five or more asking at once, and withNamedLock asks again for them. Runs
// in the MySQL and TiDB rounds only.
import crypto from "node:crypto";
import { sql } from "kysely";
import { describe, expect, it } from "vitest";
import { MYSQL_ADMIN_URL, TIDB_ADMIN_URL } from "../../__tests__/mysql-under-test";
import { storeKind } from "../../__tests__/store-under-test";
import { TEST_DATABASE_PREFIX } from "../../__tests__/test-databases-setup";
import { migrateUp } from "../connect";
import { connectMysql, withNamedLock } from "../mysql";

const kind = storeKind();
const ADMIN_URL = kind === "tidb" ? TIDB_ADMIN_URL : MYSQL_ADMIN_URL;

describe.runIf(kind === "mysql" || kind === "tidb")("MySQL's named lock (D-129)", () => {
  it("lets twelve asking at once in one at a time, every one of them in turn", async () => {
    const connection = connectMysql(ADMIN_URL, 13);
    const name = `pinpoint:test-${crypto.randomBytes(6).toString("hex")}`;
    let inside = 0;
    let most = 0;
    let finished = 0;
    try {
      await Promise.all(
        Array.from({ length: 12 }, () =>
          connection.db.connection().execute((one) =>
            withNamedLock(one, name, 30, async () => {
              inside += 1;
              most = Math.max(most, inside);
              // Held a while, as a migration holds it, so the others really wait.
              await new Promise((done) => setTimeout(done, 100));
              inside -= 1;
              finished += 1;
            }),
          ),
        ),
      );
    } finally {
      await connection.close();
    }
    expect(finished).toBe(12);
    expect(most).toBe(1);
  });

  // Eight servers starting at once, each bringing its own database up to date. Kysely's own lock
  // has one name for the whole database server, so they all ask for it together, and the eight
  // run one after another. On a hosted database (PINPOINT_TEST_REMOTE) one takes about a minute,
  // so the eight get fifteen.
  const limit = process.env.PINPOINT_TEST_REMOTE === "1" ? 900_000 : 120_000;
  it("brings eight databases up to date at the same moment", { timeout: limit }, async () => {
    const admin = connectMysql(ADMIN_URL, 1);
    const names = Array.from({ length: 8 }, () => `${TEST_DATABASE_PREFIX}lock_${crypto.randomBytes(6).toString("hex")}`);
    const connections = names.map((name) => {
      const url = new URL(ADMIN_URL);
      url.pathname = `/${name}`;
      return connectMysql(url.toString(), 2);
    });
    try {
      for (const name of names) await sql`create database ${sql.id(name)} character set utf8mb4 collate utf8mb4_bin`.execute(admin.db);
      await Promise.all(connections.map((c) => migrateUp(c.db, "mysql")));
      for (const name of names) {
        const { rows } = await sql<{ n: number }>`select count(*) as n from information_schema.tables where table_schema = ${name}`.execute(admin.db);
        expect(Number(rows[0]!.n)).toBeGreaterThan(19);
      }
    } finally {
      await Promise.all(connections.map((c) => c.close()));
      for (const name of names) await sql`drop database if exists ${sql.id(name)}`.execute(admin.db);
      await admin.close();
    }
  });
});
