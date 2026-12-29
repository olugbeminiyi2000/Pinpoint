// The server's tests are the suite every store must pass (M3 step 10, D-124), so none of them may
// reach past the store to a database itself: what they need beyond the routes and the `Store` goes
// through `arrange` (store-under-test.ts), which each store writes in its own terms. This test reads
// every test file that runs against a store and names any that does.
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { storeKind } from "./store-under-test";

const PACKAGES = path.resolve(__dirname, "../../..");
const SUITE = [
  ...fs.readdirSync(__dirname).filter((f) => f.endsWith(".test.ts")).map((f) => path.join(__dirname, f)),
  path.join(PACKAGES, "cli/src/__tests__/cli.test.ts"),
  path.join(PACKAGES, "mcp/src/__tests__/mcp.test.ts"),
];
// Ways to reach a database other than through the store.
const REACHING = [
  { said: "imports drizzle-orm", pattern: /from "drizzle-orm/ },
  { said: "imports Kysely", pattern: /from "kysely"/ },
  { said: "imports a database driver", pattern: /from "(postgres|pg|mysql2|better-sqlite3|tedious|mongodb)"/ },
  { said: "imports the database code", pattern: /from "\.\.\/db\// },
  { said: "uses the Postgres store's own test database", pattern: /test-database"|freshDatabase|PostgresStore|SqlStore|MongoStore/ },
  { said: "uses a database connection", pattern: /\.connection\b|\bdb\.url\b/ },
];

// The files that break a rule, and which.
function reachingPast(files: { name: string; text: string }[]): string[] {
  return files.flatMap(({ name, text }) => REACHING.filter((r) => r.pattern.test(text)).map((r) => `${name} ${r.said}`));
}

describe("the store suite stays the same for every store (D-124)", () => {
  it("no test file that runs against a store reaches past it to a database", () => {
    const files = SUITE.filter((f) => f !== __filename).map((f) => ({ name: path.relative(PACKAGES, f).replace(/\\/g, "/"), text: fs.readFileSync(f, "utf8") }));
    expect(files.length).toBeGreaterThan(10);
    expect(reachingPast(files)).toEqual([]);
  });

  it("would catch each way of reaching past", () => {
    const caught = reachingPast([
      { name: "a", text: 'import { sql } from "drizzle-orm";' },
      { name: "b", text: 'import postgres from "postgres";' },
      { name: "c", text: 'import { schema } from "../db/schema";' },
      { name: "d", text: "const db = await freshDatabase();" },
      { name: "e", text: "await db.connection.db.execute(q);" },
      { name: "f", text: 'await db.store.saveProject({ key: "x" });' },
      { name: "g", text: 'import { sql } from "kysely";' },
      { name: "h", text: 'import pg from "pg";' },
      { name: "i", text: "const store = new SqlStore(db);" },
      { name: "j", text: 'import mysql from "mysql2";' },
      { name: "k", text: 'import Database from "better-sqlite3";' },
      { name: "l", text: 'import * as Tedious from "tedious";' },
      { name: "m", text: 'import { MongoClient } from "mongodb";' },
      { name: "n", text: "const store = new MongoStore(client, db);" },
    ]);
    expect(caught.map((c) => c.split(" ")[0])).toEqual(["a", "b", "c", "d", "e", "g", "h", "i", "j", "k", "l", "m", "n"]);
  });
});

describe("which store the suite runs on", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("is Postgres unless PINPOINT_TEST_STORE names another it knows", () => {
    vi.stubEnv("PINPOINT_TEST_STORE", undefined);
    expect(storeKind()).toBe("postgres");
    vi.stubEnv("PINPOINT_TEST_STORE", "postgres");
    expect(storeKind()).toBe("postgres");
    vi.stubEnv("PINPOINT_TEST_STORE", "sqlite");
    expect(storeKind()).toBe("sqlite");
    vi.stubEnv("PINPOINT_TEST_STORE", "mysql");
    expect(storeKind()).toBe("mysql");
    vi.stubEnv("PINPOINT_TEST_STORE", "tidb");
    expect(storeKind()).toBe("tidb");
    vi.stubEnv("PINPOINT_TEST_STORE", "mssql");
    expect(storeKind()).toBe("mssql");
    vi.stubEnv("PINPOINT_TEST_STORE", "mongodb");
    expect(storeKind()).toBe("mongodb");
    vi.stubEnv("PINPOINT_TEST_STORE", "oracle");
    expect(() => storeKind()).toThrow('PINPOINT_TEST_STORE "oracle" is not a store the tests know: postgres, sqlite, mysql, tidb, mssql, mongodb.');
  });
});
