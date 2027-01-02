import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { freshStore, storeKind, type StoreUnderTest } from "./store-under-test";

let db: StoreUnderTest;

beforeAll(async () => {
  db = await freshStore();
});

afterAll(async () => {
  await db?.drop();
});

const EXPECTED = {
  postgres: { name: "PostgreSQL", group: "tested" },
  sqlite: { name: "SQLite", group: "tested" },
  mysql: { name: "MySQL", group: "tested" },
  tidb: { name: "TiDB", group: "tested look-alike" },
  mssql: { name: "SQL Server", group: "tested" },
  mongodb: { name: "MongoDB", group: "tested" },
} as const;

describe("the start check (D-130)", () => {
  it("names the database and its group, and finds nothing missing", async () => {
    const check = await db.store.checkDatabase();
    expect({ name: check.name, group: check.group, missing: check.missing }).toEqual({ ...EXPECTED[storeKind()], missing: [] });
    expect(check.version).toMatch(/^\d+(\.\d+)+([-+][\w.-]+)?$/);
  });

  it("leaves nothing behind, so it can run at every start", async () => {
    await db.store.checkDatabase();
    await db.store.checkDatabase();
    const owner = await db.store.savePerson(`check-${randomUUID()}@example.com`, "Check");
    expect(await db.store.projectCards({ personId: owner.id, owner: true })).toEqual([]);
  });
});
