// Opening the store from one setting (M3 step 13): which database an address names, and opening
// it as the server does at start: set up, checked, and refused in plain words when it cannot be
// used. SQLite runs in every round, as it needs nothing; each other database in its own round.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sql } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import { MONGO_URL } from "../../__tests__/mongo-under-test";
import { MSSQL_ADMIN_URL } from "../../__tests__/mssql-under-test";
import { MYSQL_ADMIN_URL, TIDB_ADMIN_URL } from "../../__tests__/mysql-under-test";
import { storeKind } from "../../__tests__/store-under-test";
import { freshDatabase } from "../../__tests__/test-database";
import { TEST_DATABASE_PREFIX } from "../../__tests__/test-databases-setup";
import { connectMongo } from "../../db/mongo";
import { connectMssql } from "../../db/mssql";
import { connectMysql } from "../../db/mysql";
import { connectSqlite } from "../../db/sqlite";
import { ADDRESS_FORMS, nameAddress, openStore, sqliteRefusal, unreachable, type Opened } from "../open-store";

const kind = storeKind();
const later: (() => Promise<void>)[] = [];
afterAll(async () => {
  for (const undo of later.reverse()) await undo();
});

// The store an opening gave, closed when the file ends.
function opened(result: Opened) {
  if (!result.ok) throw new Error(`expected the store to open, but: ${result.words}`);
  later.push(() => result.store.close());
  return result;
}

const LATER_VERSION = "a later version of Pinpoint has brought its data up to date";

describe("which database an address names", () => {
  it.each([
    ["postgres://pinpoint:secret@db.example.com:5432/pinpoint", "postgres", "db.example.com:5432"],
    ["postgresql://pinpoint:secret@db.example.com/pinpoint?sslmode=require", "postgres", "db.example.com"],
    ["mysql://root:secret@127.0.0.1:3307/pinpoint", "mysql", "127.0.0.1:3307"],
    ["mssql://sa:secret@sql.example.com:1433/pinpoint", "mssql", "sql.example.com:1433"],
    ["sqlserver://sa:secret@sql.example.com/pinpoint", "mssql", "sql.example.com"],
    ["mongodb://ada:secret@a.example.com:27017,b.example.com:27017/pinpoint?replicaSet=rs0", "mongodb", "a.example.com:27017,b.example.com:27017"],
    ["mongodb+srv://ada:secret@cluster0.abcde.mongodb.net/pinpoint", "mongodb", "cluster0.abcde.mongodb.net"],
    ["  POSTGRES://pinpoint@localhost/pinpoint  ", "postgres", "localhost"],
  ])("%s is %s, at %s, the password left out", (address, expected, where) => {
    const named = nameAddress(address);
    expect(named).toMatchObject({ kind: expected, target: address.trim(), where });
    expect(JSON.stringify((named as { where: string }).where)).not.toContain("secret");
  });

  it("reads a SQLite file from the folder the server starts in, or a full path", () => {
    expect(nameAddress("sqlite:./data/pinpoint.db")).toEqual({ kind: "sqlite", target: path.resolve("data/pinpoint.db"), where: path.resolve("data/pinpoint.db") });
    expect(nameAddress("sqlite:pinpoint.db")).toMatchObject({ kind: "sqlite", target: path.resolve("pinpoint.db") });
    expect(nameAddress("sqlite:///srv/pinpoint.db")).toMatchObject({ kind: "sqlite", target: path.resolve("/srv/pinpoint.db") });
    expect(nameAddress("sqlite://./pinpoint.db")).toMatchObject({ kind: "sqlite", target: path.resolve("pinpoint.db") });
  });

  it("refuses a SQLite address with no file", () => {
    expect(nameAddress("sqlite:")).toEqual({ refused: `Pinpoint cannot open SQLite: the address names no file. ${ADDRESS_FORMS}` });
  });

  it.each([
    ["https://ada:secret@db.example.com/pinpoint", 'an address that starts with "https:"'],
    ["redis://ada:secret@cache.example.com", 'an address that starts with "redis:"'],
    ["db.example.com:5432/pinpoint", 'an address that starts with "db.example.com:"'],
    ["/srv/pinpoint.db", "an address with no kind at its start"],
    ["", "an address with no kind at its start"],
  ])("refuses %j, saying what it takes and never the address", (address, said) => {
    const named = nameAddress(address);
    expect(named).toEqual({ refused: `Pinpoint cannot tell which database PINPOINT_DATABASE_URL names: it holds ${said}. ${ADDRESS_FORMS}` });
    expect((named as { refused: string }).refused).not.toContain("secret");
  });
});

describe("opening SQLite, as the server does at start", () => {
  const folder = path.join(os.tmpdir(), `pinpoint-open-${crypto.randomBytes(6).toString("hex")}`);

  it("makes the file and its folder, sets the tables up, checks it, and keeps what it holds when opened again", async () => {
    const file = path.join(folder, "new", "pinpoint.db");
    const first = opened(await openStore(`sqlite:${file}`));
    expect({ kind: first.kind, name: first.check.name, group: first.check.group, missing: first.check.missing }).toEqual({ kind: "sqlite", name: "SQLite", group: "tested", missing: [] });
    const ada = await first.store.savePerson("ada@example.com", "Ada");
    await first.store.close();
    const again = opened(await openStore(`sqlite:${file}`));
    expect((await again.store.savePerson("ada@example.com", "Ada")).id).toBe(ada.id);
  });

  it("refuses data a later version of Pinpoint set up, and leaves it as it is", async () => {
    const file = path.join(folder, "later.db");
    const first = opened(await openStore(`sqlite:${file}`));
    await first.store.close();
    const raw = connectSqlite(file);
    await sql`insert into kysely_migration (name, timestamp) values ('9999_from_a_later_version', '2030-01-01T00:00:00.000Z')`.execute(raw.db);
    const result = await openStore(`sqlite:${file}`);
    expect(result).toEqual({
      ok: false,
      words: `Pinpoint cannot start on this database: ${LATER_VERSION} (migration 9999_from_a_later_version, which this version does not know). Start that version of Pinpoint or a later one; this one would not read the data rightly.`,
    });
    const { rows } = await sql<{ n: number }>`select count(*) as n from kysely_migration`.execute(raw.db);
    await raw.close();
    // Every migration this version has, and the later one: nothing run, nothing taken away.
    expect(Number(rows[0]!.n)).toBe(fs.readdirSync(path.resolve(import.meta.dirname, "../../../migrations/sqlite")).length + 1);
  });
});

describe("a database that cannot be reached", () => {
  it("is named by its host only, with what to do", async () => {
    const result = await openStore("postgres://pinpoint:secret@127.0.0.1:1/pinpoint");
    expect(result.ok).toBe(false);
    const words = (result as { words: string }).words;
    expect(words).toMatch(/^Pinpoint: cannot reach the database at 127\.0\.0\.1:1 \(.+\)\. Check PINPOINT_DATABASE_URL, and that the database is running\.$/);
    expect(words).not.toContain("secret");
    expect(((await openStore("postgres://pinpoint@127.0.0.1:1/pinpoint", 'Start it with "npm run db:up".')) as { words: string }).words).toMatch(/Start it with "npm run db:up"\.$/);
  });

  // SQL Server says the same for a database that does not exist as for a wrong password (seen by hand, D-135).
  it("on SQL Server, says a refused login may be a database not made yet", () => {
    const refused = new Error("Login failed for user 'sa'.");
    expect(unreachable("mssql", "127.0.0.1:1434", refused, "Check PINPOINT_DATABASE_URL, and that the database is running.")).toBe(
      "Pinpoint: cannot reach the database at 127.0.0.1:1434 (Login failed for user 'sa'.). The database named in the address may not exist yet, or the user name or password is wrong. Check PINPOINT_DATABASE_URL, and that the database is running.",
    );
    expect(unreachable("postgres", "127.0.0.1:5432", refused, "Check.")).toBe("Pinpoint: cannot reach the database at 127.0.0.1:5432 (Login failed for user 'sa'.). Check.");
    expect(unreachable("mssql", "127.0.0.1:1434", new Error("connect ECONNREFUSED"), "Check.")).toBe("Pinpoint: cannot reach the database at 127.0.0.1:1434 (connect ECONNREFUSED). Check.");
  });

  // A user MySQL 8 has not signed in yet, over a connection without TLS (seen on the compose file's first start, D-141).
  it("on MySQL, says how to let a user sign in the first time", () => {
    const refused = new Error("Server requested authentication using caching_sha2_password, which needs the server's RSA public key.");
    expect(unreachable("mysql", "mysql:3306", refused, "Check PINPOINT_DATABASE_URL, and that the database is running.")).toBe(
      'Pinpoint: cannot reach the database at mysql:3306 (Server requested authentication using caching_sha2_password, which needs the server\'s RSA public key.). MySQL 8 signs a user in over an encrypted connection: add ssl={"rejectUnauthorized":true} to the address (hosted MySQL services need it anyway), or, on a private network only, allowPublicKeyRetrieval=true. Check PINPOINT_DATABASE_URL, and that the database is running.',
    );
    expect(unreachable("postgres", "127.0.0.1:5432", refused, "Check.")).not.toContain("MySQL 8");
  });
});

describe.runIf(kind === "postgres")("opening Postgres", () => {
  // Each case makes a database and its tables, then opens it: in a whole round, with every other
  // file making its own at the same moment, that has taken more than the usual 20 s, as on MySQL.
  const MAKES_A_DATABASE = 120_000;

  it("opens a database set up already, and refuses data a later version set up", { timeout: MAKES_A_DATABASE }, async () => {
    const db = await freshDatabase();
    later.push(db.drop);
    const result = opened(await openStore(db.url));
    expect({ kind: result.kind, name: result.check.name, missing: result.check.missing }).toEqual({ kind: "postgres", name: "PostgreSQL", missing: [] });
    await sql`insert into kysely_migration (name, timestamp) values ('9999_from_a_later_version', '2030-01-01T00:00:00.000Z')`.execute(db.connection.db);
    expect(await openStore(db.url)).toMatchObject({ ok: false, words: expect.stringContaining(`${LATER_VERSION} (migration 9999_from_a_later_version,`) });
  });

  it("refuses a database the start check finds lacking, in the check's words", { timeout: MAKES_A_DATABASE }, async () => {
    const db = await freshDatabase();
    later.push(db.drop);
    await sql`alter table event drop constraint event_comment_id_comment_id_fk`.execute(db.connection.db);
    const result = await openStore(db.url);
    expect(result).toMatchObject({ ok: false, words: expect.stringMatching(/^Pinpoint cannot start on PostgreSQL .+\n {2}- foreign keys: a thread line for a comment that does not exist was kept\.\n/) });
  });
});

describe.runIf(kind === "mysql" || kind === "tidb")("opening MySQL, and TiDB through the same address", () => {
  // It makes a database and all its tables, which takes a setup's time: in a whole round, with
  // other files making theirs, it once took more than the usual 20 s (D-141).
  it("sets an empty database up and checks it", { timeout: 120_000 }, async () => {
    const adminUrl = kind === "tidb" ? TIDB_ADMIN_URL : MYSQL_ADMIN_URL;
    const name = `${TEST_DATABASE_PREFIX}open_${crypto.randomBytes(6).toString("hex")}`;
    const admin = connectMysql(adminUrl, 1);
    await sql`create database ${sql.id(name)} character set utf8mb4 collate utf8mb4_bin`.execute(admin.db);
    later.push(async () => {
      await sql`drop database if exists ${sql.id(name)}`.execute(admin.db);
      await admin.close();
    });
    const url = new URL(adminUrl);
    url.pathname = `/${name}`;
    const result = opened(await openStore(url.toString()));
    expect({ kind: result.kind, name: result.check.name, missing: result.check.missing }).toEqual({ kind: "mysql", name: kind === "tidb" ? "TiDB" : "MySQL", missing: [] });
  });
});

describe.runIf(kind === "mssql")("opening SQL Server", () => {
  // Each case makes its own database and its tables, which takes a setup's time (vitest.config.ts).
  const MAKES_A_DATABASE = 120_000;

  async function emptyDatabase(readsWithoutWaiting: boolean) {
    const name = `${TEST_DATABASE_PREFIX}open_${crypto.randomBytes(6).toString("hex")}`;
    const admin = connectMssql(MSSQL_ADMIN_URL, 1);
    await sql`create database ${sql.id(name)}`.execute(admin.db);
    if (readsWithoutWaiting) await sql`alter database ${sql.id(name)} set read_committed_snapshot on`.execute(admin.db);
    later.push(async () => {
      await sql`alter database ${sql.id(name)} set single_user with rollback immediate`.execute(admin.db);
      await sql`drop database if exists ${sql.id(name)}`.execute(admin.db);
      await admin.close();
    });
    const url = new URL(MSSQL_ADMIN_URL);
    url.pathname = `/${name}`;
    return url.toString();
  }

  it("sets an empty database up and checks it", async () => {
    const result = opened(await openStore(await emptyDatabase(true)));
    expect({ kind: result.kind, name: result.check.name, missing: result.check.missing }).toEqual({ kind: "mssql", name: "SQL Server", missing: [] });
  }, MAKES_A_DATABASE);

  it("refuses a database made as SQL Server makes one by default, where readers wait", async () => {
    const result = await openStore(await emptyDatabase(false));
    expect(result).toMatchObject({ ok: false, words: expect.stringContaining("Pinpoint cannot start on SQL Server") });
    expect((result as { words: string }).words).toMatch(/\n {2}- reading: a read waited for a change still going on to the same row\./);
  }, MAKES_A_DATABASE);
});

describe.runIf(kind === "mongodb")("opening MongoDB", () => {
  // Each case makes a database and sets it up, which in a whole round has taken more than 20 s, as on Postgres.
  const SINGLE_URL = process.env.PINPOINT_TEST_MONGO_SINGLE_URL ?? "mongodb://127.0.0.1:27019/?directConnection=true";
  const address = (server: string) => {
    const url = new URL(server);
    url.pathname = `/${TEST_DATABASE_PREFIX}open_${crypto.randomBytes(6).toString("hex")}`;
    return url.toString();
  };
  async function dropLater(url: string) {
    later.push(async () => {
      const mongo = await connectMongo(url, 1);
      await mongo.db.dropDatabase();
      await mongo.close();
    });
  }

  it("sets an empty database up, records its data version, and refuses data a later version set up", { timeout: 120_000 }, async () => {
    const url = address(MONGO_URL);
    await dropLater(url);
    const result = opened(await openStore(url));
    expect({ kind: result.kind, name: result.check.name, missing: result.check.missing }).toEqual({ kind: "mongodb", name: "MongoDB", missing: [] });
    await result.store.close();
    const mongo = await connectMongo(url, 1);
    const meta = mongo.db.collection<{ _id: string; data_version?: number }>("meta");
    expect((await meta.findOne({ _id: "pinpoint" }))?.data_version).toBe(2);
    await meta.updateOne({ _id: "pinpoint" }, { $set: { data_version: 3 } });
    expect(await openStore(url)).toEqual({
      ok: false,
      words: `Pinpoint cannot start on this database: ${LATER_VERSION} (data version 3, which this version does not know). Start that version of Pinpoint or a later one; this one would not read the data rightly.`,
    });
    expect((await meta.findOne({ _id: "pinpoint" }))?.data_version).toBe(3);
    await mongo.close();
  });

  // Data version 2 (D-155): the roles every project started with that pass comments on get
  // `pass_on`, as the SQL migration 0015 gives them; other roles are left as they were.
  it("brings data version 1 up to 2, giving the starting Admin, Developer and Reviewer roles `pass_on`", { timeout: 120_000 }, async () => {
    const url = address(MONGO_URL);
    await dropLater(url);
    const first = opened(await openStore(url));
    await first.store.close();
    const mongo = await connectMongo(url, 1);
    const meta = mongo.db.collection<{ _id: string; data_version?: number }>("meta");
    const role = mongo.db.collection<{ _id: string; key: string | null; name: string; permissions: string[] }>("role");
    await meta.updateOne({ _id: "pinpoint" }, { $set: { data_version: 1 } });
    await role.insertMany([
      { _id: "r1", key: "admin", name: "Admin", permissions: ["view", "settings"] },
      { _id: "r2", key: "developer", name: "Builders", permissions: ["view", "fix"] },
      { _id: "r3", key: "reviewer", name: "Reviewer", permissions: ["view", "pass_on"] },
      { _id: "r4", key: "agent", name: "Agent", permissions: ["view", "reply"] },
      { _id: "r5", key: null, name: "Designer", permissions: ["view"] },
    ]);
    const again = opened(await openStore(url));
    await again.store.close();
    expect((await role.find({}, { sort: { name: 1 } }).toArray()).map((r) => [r.name, r.permissions])).toEqual([
      ["Admin", ["view", "settings", "pass_on"]],
      ["Agent", ["view", "reply"]],
      ["Builders", ["view", "fix", "pass_on"]],
      ["Designer", ["view"]],
      ["Reviewer", ["view", "pass_on"]],
    ]);
    expect((await meta.findOne({ _id: "pinpoint" }))?.data_version).toBe(2);
    await mongo.close();
  });

  it("refuses a single server, which cannot do transactions", async () => {
    const url = address(SINGLE_URL);
    await dropLater(url);
    expect(await openStore(url)).toMatchObject({ ok: false, words: expect.stringContaining("transactions: MongoDB does them only on a replica set") });
  });
});

describe("a SQLite driver that will not load (D-206)", () => {
  it("without its compiled part, as npm 12 installs it, says the two commands that mend it", () => {
    const said = sqliteRefusal("/a/pinpoint-data/pinpoint.db", "Could not locate the bindings file. Tried:\n → /a/node_modules/better-sqlite3/build/better_sqlite3.node");
    expect(said).toContain("Pinpoint: cannot open the SQLite file /a/pinpoint-data/pinpoint.db (Could not locate the bindings file.");
    expect(said).toContain("npm install-scripts approve better-sqlite3, then: npm rebuild better-sqlite3");
  });

  it("built for another Node.js, says to rebuild it", () => {
    const said = sqliteRefusal("x.db", "The module was compiled against a different Node.js version using NODE_MODULE_VERSION 127.");
    expect(said).toContain("built for another version of Node.js");
    expect(said).toContain("npm rebuild better-sqlite3");
    expect(said).not.toContain("approve");
  });

  it("for any other reason, says only what SQLite said", () => {
    expect(sqliteRefusal("x.db", "unable to open database file")).toBe("Pinpoint: cannot open the SQLite file x.db (unable to open database file).");
  });
});
