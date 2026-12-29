// What the start check (D-130) says about databases that lack what the store relies on. Each case
// is a real database made to lack one thing, as people's databases can:
//   - SQLite with foreign keys off, which is SQLite's own default for a file opened by hand;
//   - MySQL tables made with the old MyISAM engine, which keeps no transactions, no foreign keys and
//     no row locks (it still takes the same SQL, so nothing else would notice);
//   - SQL Server with READ_COMMITTED_SNAPSHOT off, its own default, where a read waits for a change
//     still going on; and a database kept at an old compatibility level (as one moved up from an
//     older SQL Server often is), which cannot read inside JSON;
//   - a first setup run without its lock, on Postgres, MySQL and SQL Server;
//   - a single MongoDB server, not a replica set, as a plain `docker run mongo` starts, which
//     cannot do transactions; and a MongoDB database missing a unique rule;
//   - JSON read the wrong way.
// And how it names databases from their own words, which needs none. Each database's cases run in
// its own round.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sql } from "kysely";
import { afterAll, describe, expect, it } from "vitest";
import { MONGO_URL } from "../../__tests__/mongo-under-test";
import { MSSQL_ADMIN_URL } from "../../__tests__/mssql-under-test";
import { MYSQL_ADMIN_URL } from "../../__tests__/mysql-under-test";
import { storeKind } from "../../__tests__/store-under-test";
import { freshDatabase } from "../../__tests__/test-database";
import { TEST_DATABASE_PREFIX } from "../../__tests__/test-databases-setup";
import { checkMongo, identifyMongo } from "../../store/mongo-check";
import { mssqlAccent, mysqlAccent, postgresAccent, sqliteAccent, type Accent } from "../../store/sql-accent";
import { checkDatabase, foreignKeysHold, identify, jsonWorks, oneTaskLockHolds, readsDoNotWait, refusal, rowLocksHold, startLine } from "../../store/start-check";
import { migrateUp } from "../connect";
import { connectMongo, setUpMongo, type Mongo } from "../mongo";
import { connectMssql } from "../mssql";
import { connectMysql } from "../mysql";
import { connectSqlite } from "../sqlite";

const kind = storeKind();
const later: (() => Promise<void>)[] = [];
afterAll(async () => {
  for (const undo of later.reverse()) await undo();
});

// A first setup with no lock around it: only a transaction.
const unlocked = (accent: Accent): Accent => ({ ...accent, firstSetupAlone: (db, work) => db.transaction().execute(work) });

describe("naming a database from its own words (D-130)", () => {
  it.each([
    ["postgres", "PostgreSQL 17.2 on x86_64-pc-linux-musl, compiled by gcc", "PostgreSQL", "17.2", "tested"],
    ["postgres", "PostgreSQL 16.4 (Debian 16.4-1.pgdg120+1) on x86_64-pc-linux-gnu", "PostgreSQL", "16.4", "tested"],
    ["postgres", "CockroachDB CCL v24.1.0 (x86_64-pc-linux-gnu, built 2024/05/15)", "CockroachDB", "24.1.0", "not tested"],
    ["postgres", "PostgreSQL 11.2-YB-2.20.1.0-b0 on x86_64-pc-linux-gnu", "YugabyteDB", "2.20.1.0", "not tested"],
    ["mysql", "8.4.3", "MySQL", "8.4.3", "tested"],
    ["mysql", "8.0.39-0ubuntu0.22.04.1", "MySQL", "8.0.39", "tested"],
    ["mysql", "8.0.11-TiDB-v8.5.3", "TiDB", "8.5.3", "tested look-alike"],
    ["mysql", "8.0.11-TiDB-v7.5.2", "TiDB", "7.5.2", "not tested"],
    ["mysql", "11.4.2-MariaDB-ubu2404", "MariaDB", "11.4.2", "not tested"],
    ["mysql", "5.5.5-10.11.6-MariaDB-0+deb12u1", "MariaDB", "10.11.6", "not tested"],
    ["mysql", "8.0.34-Vitess", "Vitess", "8.0.34", "not tested"],
    ["mysql", "8.0.mysql_aurora.3.05.2", "Aurora MySQL", "3.05.2", "not tested"],
    ["sqlite", "3.46.1", "SQLite", "3.46.1", "tested"],
    [
      "mssql",
      "Microsoft SQL Server 2025 (RTM-CU11-GDR) (KB5133577) - 17.0.5075.4 (X64) \n\tDec  2 2026 22:35:02 \n\tCopyright (C) 2025 Microsoft Corporation\n\tEnterprise Developer Edition (64-bit) on Linux (Ubuntu 24.04.5 LTS) <X64>",
      "SQL Server",
      "17.0.5075.4",
      "tested",
    ],
    ["mssql", "Microsoft SQL Server 2019 (RTM-CU27) (KB5037331) - 15.0.4375.4 (X64) \n\tStandard Edition (64-bit) on Windows Server 2022 Datacenter", "SQL Server", "15.0.4375.4", "tested"],
    ["mssql", "Microsoft SQL Azure (RTM) - 12.0.2000.8 \n\tMay 22 2025 11:39:25 \n\tCopyright (C) 2022 Microsoft Corporation", "Azure SQL", "12.0.2000.8", "not tested"],
    ["mssql", "Babelfish for Aurora PostgreSQL with SQL Server Compatibility - 12.0.2000.8\nPostgreSQL 15.4 on x86_64-pc-linux-gnu (Babelfish 3.4.0)", "Babelfish", "3.4.0", "not tested"],
  ] as const)("%s: %s", (family, words, name, version, group) => {
    expect(identify(family, words)).toEqual({ name, version, group, tooOld: null });
  });

  it("MongoDB and those speaking its language, from their build information and address", () => {
    const at = ["cluster0.ab1cd.mongodb.net:27017"];
    expect(identifyMongo({ version: "8.0.4" }, at)).toEqual({ name: "MongoDB", version: "8.0.4", group: "tested", tooOld: null });
    expect(identifyMongo({ version: "4.2.0" }, at).tooOld).toBeNull();
    // Atlas adds its build's own mark after the numbers.
    expect(identifyMongo({ version: "8.0.40-patch-1d3ae863dea" }, at)).toEqual({ name: "MongoDB", version: "8.0.40-patch-1d3ae863dea", group: "tested", tooOld: null });
    expect(identifyMongo({ version: "4.0.28-patch-1d3ae863dea" }, at).tooOld).toBe("the version: MongoDB 4.2 or later is needed, and this is 4.0.28-patch-1d3ae863dea.");
    expect(identifyMongo({ version: "4.0.28" }, at).tooOld).toBe("the version: MongoDB 4.2 or later is needed, and this is 4.0.28.");
    expect(identifyMongo({ version: "7.0.77", ferretdb: { version: "v2.1.0" } }, at)).toEqual({ name: "FerretDB", version: "2.1.0", group: "not tested", tooOld: null });
    expect(identifyMongo({ version: "5.0.0" }, ["pinpoint.cluster-c1x2y3.eu-west-1.docdb.amazonaws.com:27017"])).toMatchObject({ name: "Amazon DocumentDB", group: "not tested" });
    expect(identifyMongo({ version: "4.2.0" }, ["pinpoint.mongo.cosmos.azure.com:10255"])).toMatchObject({ name: "Azure Cosmos DB", group: "not tested" });
    expect(identifyMongo({}, at)).toMatchObject({ name: "A database speaking MongoDB's language", group: "not tested" });
  });

  it("refuses a tested database too old for Pinpoint's tables, saying which version it needs", () => {
    expect(identify("postgres", "PostgreSQL 12.18 on x86_64-pc-linux-gnu").tooOld).toBe("the version: PostgreSQL 13 or later is needed, and this is 12.18.");
    expect(identify("mysql", "8.0.12").tooOld).toBe("the version: MySQL 8.0.13 or later is needed, and this is 8.0.12.");
    expect(identify("mysql", "5.7.44-log").tooOld).toBe("the version: MySQL 8.0.13 or later is needed, and this is 5.7.44.");
    expect(identify("sqlite", "3.31.1").tooOld).toBe("the version: SQLite 3.33 or later is needed, and this is 3.31.1.");
    expect(identify("postgres", "PostgreSQL 13.0 on x86_64").tooOld).toBeNull();
    expect(identify("mysql", "8.0.13").tooOld).toBeNull();
    expect(identify("mssql", "Microsoft SQL Server 2014 (SP3) (KB4022619) - 12.0.6024.0 (X64)").tooOld).toBe("the version: SQL Server 2016 (13.0) or later is needed, and this is 12.0.6024.0.");
    expect(identify("mssql", "Microsoft SQL Server 2016 (RTM) - 13.0.1601.5 (X64)").tooOld).toBeNull();
  });

  it("says in one line what it starts on, and refuses naming each thing missing", () => {
    expect(startLine({ name: "PostgreSQL", version: "17.2", group: "tested", missing: [] })).toBe("Database: PostgreSQL 17.2, tested with Pinpoint.");
    expect(startLine({ name: "TiDB", version: "8.5.3", group: "tested look-alike", missing: [] })).toBe("Database: TiDB 8.5.3, a look-alike tested with Pinpoint.");
    expect(startLine({ name: "MariaDB", version: "11.4.2", group: "not tested", missing: [] })).toBe(
      "Database: MariaDB 11.4.2, not tested with Pinpoint; checked at start, it does everything Pinpoint relies on.",
    );
    expect(refusal({ name: "PostgreSQL", version: "17.2", group: "tested", missing: [] })).toBeNull();
    expect(refusal({ name: "PostgreSQL", version: "12.18", group: "tested", missing: ["the version: PostgreSQL 13 or later is needed, and this is 12.18."] })).toBe(
      [
        "Pinpoint cannot start on PostgreSQL 12.18: it does not do what Pinpoint relies on to keep comments safe.",
        "  - the version: PostgreSQL 13 or later is needed, and this is 12.18.",
        "Pinpoint is tested on PostgreSQL 13 and later, SQLite 3.33 and later, MySQL 8.0.13 and later, SQL Server 2016 (13.0) and later, MongoDB 4.2 and later (on a replica set), and TiDB v8.5 and later (which speaks MySQL's language).",
      ].join("\n"),
    );
    expect(refusal({ name: "MariaDB", version: "11.4.2", group: "not tested", missing: ["foreign keys: x.", "row locks: y."] })).toBe(
      [
        "Pinpoint cannot start on MariaDB 11.4.2: it does not do what Pinpoint relies on to keep comments safe.",
        "  - foreign keys: x.",
        "  - row locks: y.",
        "MariaDB is not a database Pinpoint has been tested on, so it was checked at start.",
        "Pinpoint is tested on PostgreSQL 13 and later, SQLite 3.33 and later, MySQL 8.0.13 and later, SQL Server 2016 (13.0) and later, MongoDB 4.2 and later (on a replica set), and TiDB v8.5 and later (which speaks MySQL's language).",
      ].join("\n"),
    );
  });
});

describe.runIf(kind === "sqlite")("the start check on SQLite lacking something (D-130)", () => {
  async function sqliteFile() {
    const file = path.join(os.tmpdir(), `pinpoint-test-${crypto.randomBytes(6).toString("hex")}.db`);
    const connection = connectSqlite(file);
    await migrateUp(connection.db, "sqlite");
    later.push(async () => {
      await connection.close();
      for (const end of ["", "-wal", "-shm"]) fs.rmSync(`${file}${end}`, { force: true });
    });
    return connection.db;
  }

  it("refuses foreign keys that are off, and nothing else", async () => {
    const db = await sqliteFile();
    await sql`pragma foreign_keys = off`.execute(db);
    const check = await checkDatabase(db, sqliteAccent);
    expect(check.missing).toEqual(["foreign keys: a thread line for a comment that does not exist was kept."]);
  });

  // A version too old stops the check before anything is tried: its tables may not be what the
  // tries expect.
  it("refuses a version too old, and tries nothing more", async () => {
    const db = await sqliteFile();
    const check = await checkDatabase(db, { ...sqliteAccent, version: () => sql<string>`'3.31.1'`, listHas: () => sql`no_such_function(1)` });
    expect(check).toEqual({ name: "SQLite", version: "3.31.1", group: "tested", missing: ["the version: SQLite 3.33 or later is needed, and this is 3.31.1."] });
  });

  it("refuses JSON read the wrong way, naming what came out wrong", async () => {
    const db = await sqliteFile();
    expect(await jsonWorks(db, { ...sqliteAccent, listHas: () => sql`1 = 1` })).toBe("JSON functions: reading inside a document or a list gave the wrong answer for has_delete.");
    expect(await jsonWorks(db, { ...sqliteAccent, placeIn: () => sql`1 = 1` })).toBe(
      "JSON functions: reading inside a document or a list gave the wrong answer for in_part_of_a_name, underscore_as_anything, in_other_case.",
    );
    expect(await jsonWorks(db, { ...sqliteAccent, listLength: () => sql`no_such_function(1)` })).toMatch(/^JSON functions: they could not be used \(.*no_such_function/);
    expect((await checkDatabase(db, { ...sqliteAccent, listHas: () => sql`1 = 1` })).missing).toEqual(["JSON functions: reading inside a document or a list gave the wrong answer for has_delete."]);
  });
});

describe.runIf(kind === "mysql")("the start check on MySQL lacking something (D-130)", () => {
  // Pinpoint's tables made with MyISAM, in one-byte text so its shorter keys fit; the rest as Pinpoint makes them.
  async function myisamDatabase() {
    const name = `${TEST_DATABASE_PREFIX}myisam_${crypto.randomBytes(6).toString("hex")}`;
    const admin = connectMysql(MYSQL_ADMIN_URL, 1);
    await sql`create database ${sql.id(name)}`.execute(admin.db);
    const url = new URL(MYSQL_ADMIN_URL);
    url.pathname = `/${name}`;
    const connection = connectMysql(url.toString(), 4);
    later.push(async () => {
      await connection.close();
      await sql`drop database if exists ${sql.id(name)}`.execute(admin.db);
      await admin.close();
    });
    const folder = path.resolve(__dirname, "../../../migrations/mysql");
    for (const file of fs.readdirSync(folder).filter((f) => f.endsWith(".sql")).sort()) {
      const text = fs.readFileSync(path.join(folder, file), "utf8").replace(/ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin/g, "ENGINE=MyISAM DEFAULT CHARSET=latin1 COLLATE=latin1_bin");
      for (const statement of text.split("--> statement-breakpoint")) if (statement.trim()) await sql.raw(statement).execute(connection.db);
    }
    return connection.db;
  }

  it("refuses tables that cannot cancel a change, and tries nothing more", async () => {
    const db = await myisamDatabase();
    const check = await checkDatabase(db, mysqlAccent);
    expect(check).toMatchObject({ name: "MySQL", group: "tested", missing: ["transactions: a change that was cancelled was kept."] });
    // What it wrote to find that out is gone.
    expect((await sql<{ n: number }>`select count(*) as n from project`.execute(db)).rows[0]!.n).toBe(0);
  });

  it("finds such tables keep no foreign keys and no row locks either", async () => {
    const db = await myisamDatabase();
    expect(await foreignKeysHold(db, mysqlAccent)).toBe("foreign keys: a thread line for a comment that does not exist was kept.");
    expect(await rowLocksHold(db)).toBe("row locks: a second change to a row went ahead while the first held it.");
  });

  it("refuses first setups that can run at the same time", async () => {
    const connection = connectMysql(MYSQL_ADMIN_URL, 4);
    later.push(() => connection.close());
    expect(await oneTaskLockHolds(connection.db, unlocked(mysqlAccent))).toBe("the one-task lock: two first setups ran at the same time.");
    expect(await oneTaskLockHolds(connection.db, mysqlAccent)).toBeNull();
  });
});

describe.runIf(kind === "postgres")("the start check on Postgres lacking something (D-130)", () => {
  it("refuses first setups that can run at the same time", async () => {
    const database = await freshDatabase();
    later.push(() => database.drop());
    expect(await oneTaskLockHolds(database.connection.db, unlocked(postgresAccent))).toBe("the one-task lock: two first setups ran at the same time.");
    expect(await oneTaskLockHolds(database.connection.db, postgresAccent)).toBeNull();
    // The whole check tries it too, and finds nothing else missing.
    expect((await checkDatabase(database.connection.db, unlocked(postgresAccent))).missing).toEqual(["the one-task lock: two first setups ran at the same time."]);
  });
});

describe.runIf(kind === "mssql")("the start check on SQL Server lacking something (D-131)", () => {
  // Each case makes its own database and its tables, which takes a setup's time (vitest.config.ts).
  const MAKES_A_DATABASE = 120_000;

  // A database with Pinpoint's tables, as SQL Server makes one by default, changed by `setUp` first.
  async function mssqlDatabase(setUp: (name: string, admin: ReturnType<typeof connectMssql>) => Promise<void> = async () => {}) {
    const name = `${TEST_DATABASE_PREFIX}mssql_${crypto.randomBytes(6).toString("hex")}`;
    const admin = connectMssql(MSSQL_ADMIN_URL, 1);
    await sql`create database ${sql.id(name)}`.execute(admin.db);
    await sql`alter database ${sql.id(name)} set delayed_durability = forced`.execute(admin.db);
    await setUp(name, admin);
    const url = new URL(MSSQL_ADMIN_URL);
    url.pathname = `/${name}`;
    const connection = connectMssql(url.toString(), 4);
    later.push(async () => {
      await connection.close();
      await sql`alter database ${sql.id(name)} set single_user with rollback immediate`.execute(admin.db);
      await sql`drop database if exists ${sql.id(name)}`.execute(admin.db);
      await admin.close();
    });
    await migrateUp(connection.db, "mssql");
    return connection.db;
  }

  it("refuses reads that wait for a change still going on, saying how to turn on reading without waiting", async () => {
    const db = await mssqlDatabase();
    const waits = `reading: a read waited for a change still going on to the same row. Turn on READ_COMMITTED_SNAPSHOT: "alter database [name] set read_committed_snapshot on".`;
    expect(await readsDoNotWait(db, mssqlAccent)).toBe(waits);
    expect((await checkDatabase(db, mssqlAccent)).missing).toEqual([waits]);
  }, MAKES_A_DATABASE);

  it("refuses a database kept at SQL Server 2014's level, which cannot read inside JSON", async () => {
    const db = await mssqlDatabase(async (name, admin) => {
      await sql`alter database ${sql.id(name)} set compatibility_level = 120`.execute(admin.db);
      await sql`alter database ${sql.id(name)} set read_committed_snapshot on`.execute(admin.db);
    });
    expect((await checkDatabase(db, mssqlAccent)).missing).toEqual([expect.stringMatching(/^JSON functions: they could not be used \(.*openjson/i)]);
  }, MAKES_A_DATABASE);

  it("refuses first setups that can run at the same time", async () => {
    const connection = connectMssql(MSSQL_ADMIN_URL, 4);
    later.push(() => connection.close());
    expect(await oneTaskLockHolds(connection.db, unlocked(mssqlAccent))).toBe("the one-task lock: two first setups ran at the same time.");
    expect(await oneTaskLockHolds(connection.db, mssqlAccent)).toBeNull();
  });
});

describe.runIf(kind === "mongodb")("the start check on MongoDB lacking something (D-133)", () => {
  const SINGLE_URL = process.env.PINPOINT_TEST_MONGO_SINGLE_URL ?? "mongodb://127.0.0.1:27019/?directConnection=true";

  // A fresh database with Pinpoint's collections, on the server the address names.
  async function fresh(address: string): Promise<Mongo> {
    const url = new URL(address);
    url.pathname = `/${TEST_DATABASE_PREFIX}check_${crypto.randomBytes(6).toString("hex")}`;
    const mongo = await connectMongo(url.toString(), 2);
    later.push(async () => {
      await mongo.db.dropDatabase();
      await mongo.close();
    });
    await setUpMongo(mongo.db);
    return mongo;
  }

  it("refuses a single server, which cannot do transactions, saying how to get a replica set", async () => {
    const { client, db } = await fresh(SINGLE_URL);
    const check = await checkMongo(client, db);
    expect({ name: check.name, group: check.group }).toEqual({ name: "MongoDB", group: "tested" });
    expect(check.missing).toEqual([
      "transactions: MongoDB does them only on a replica set or a sharded cluster, and this is a single server. Atlas always runs a replica set; a MongoDB of your own can be started as a replica set of one (docker/docker-compose.yml shows how).",
    ]);
  });

  it("refuses a database missing a unique rule, which could keep the same comment twice", async () => {
    const { client, db } = await fresh(MONGO_URL);
    await db.collection("project").dropIndex("project_key_unique");
    expect((await checkMongo(client, db)).missing).toEqual(["unique rules: two projects with one key were both taken, so the same comment could be saved twice."]);
  });
});
