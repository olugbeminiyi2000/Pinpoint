// The SQLite tables' own defaults (D-126). The store always writes every column it reads, so the
// store suite never sees a default; but a row added another way (a later migration, a person fixing
// their database by hand) gets them, and the store must still read it. SQLite only, needs no server.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrateUp } from "../connect";
import { connectSqlite, type SqliteConnection } from "../sqlite";

const file = path.join(os.tmpdir(), `pinpoint-test-${crypto.randomBytes(6).toString("hex")}.db`);
let connection: SqliteConnection;

beforeAll(async () => {
  connection = connectSqlite(file);
  await migrateUp(connection.db, "sqlite");
});

afterAll(async () => {
  await connection.close();
  for (const end of ["", "-wal", "-shm"]) fs.rmSync(`${file}${end}`, { force: true });
});

describe("the SQLite tables' defaults (D-126)", () => {
  it("give a project given only its key and name an id, empty lists and the time it was made", async () => {
    const before = Date.now();
    await connection.db.insertInto("project").values({ key: "defaults", name: "Defaults" }).execute();
    const row = await connection.db.selectFrom("project").selectAll().where("key", "=", "defaults").executeTakeFirstOrThrow();
    expect(row.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(row.allowed_origins).toEqual([]);
    expect(row.shared_folders).toEqual([]);
    expect(row.next_comment_number).toBe(1);
    expect(row.created_at).toBeInstanceOf(Date);
    expect(row.created_at.getTime()).toBeGreaterThanOrEqual(before - 1000);
  });

  it("make a person given only an email and name not the owner", async () => {
    await connection.db.insertInto("person").values({ email: "defaults@example.com", name: "Defaults" }).execute();
    const row = await connection.db.selectFrom("person").selectAll().where("email", "=", "defaults@example.com").executeTakeFirstOrThrow();
    expect(row.owner).toBe(false);
    expect(row.disabled_at).toBeNull();
  });
});
