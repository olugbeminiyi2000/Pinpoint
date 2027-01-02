import fs from "node:fs";
import path from "node:path";
import { sql } from "kysely";
import { checkReachable, connect, DataFromLaterVersion, migrateUp, type Db, type SqlKind } from "../db/connect";
import { connectMongo, MONGO_DATA_VERSION, setUpMongo } from "../db/mongo";
import { connectMssql } from "../db/mssql";
import { connectMysql } from "../db/mysql";
import { connectSqlite } from "../db/sqlite";
import { identifyMongoDatabase } from "./mongo-check";
import { MongoStore } from "./mongo-store";
import { mssqlAccent, mysqlAccent, postgresAccent, sqliteAccent, type Accent } from "./sql-accent";
import { SqlStore } from "./sql-store";
import { identifyDatabase, refusal } from "./start-check";
import type { DatabaseCheck, Store } from "./store";

export type StoreKind = SqlKind | "mongodb";

export type Named = { kind: StoreKind; target: string; where: string };

export type Opened = { ok: true; kind: StoreKind; store: Store; check: DatabaseCheck } | { ok: false; words: string };

const SCHEMES: Record<string, StoreKind> = {
  postgres: "postgres",
  postgresql: "postgres",
  mysql: "mysql",
  mssql: "mssql",
  sqlserver: "mssql",
  mongodb: "mongodb",
  "mongodb+srv": "mongodb",
};

export const ADDRESS_FORMS =
  "It takes an address that starts with postgres://, mysql://, mssql://, mongodb:// or mongodb+srv://, or sqlite: and a file, as in sqlite:./pinpoint.db.";

export function nameAddress(address: string): Named | { refused: string } {
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(address.trim())?.[1]?.toLowerCase();
  if (scheme === "sqlite") {
    const file = address.trim().slice("sqlite:".length).replace(/^\/\/(?=\/|\.|[a-z]:)/i, "");
    if (!file) return { refused: `Pinpoint cannot open SQLite: the address names no file. ${ADDRESS_FORMS}` };
    const full = path.resolve(file);
    return { kind: "sqlite", target: full, where: full };
  }
  const kind = scheme ? SCHEMES[scheme] : undefined;
  if (!kind) {
    const said = scheme ? `an address that starts with "${scheme}:"` : "an address with no kind at its start";
    return { refused: `Pinpoint cannot tell which database PINPOINT_DATABASE_URL names: it holds ${said}. ${ADDRESS_FORMS}` };
  }
  const where = /^[^:]+:\/\/(?:[^@/]*@)?([^/?#]*)/.exec(address.trim())?.[1] || "an unnamed host";
  return { kind, target: address.trim(), where };
}

const ACCENT: Record<SqlKind, Accent> = { postgres: postgresAccent, sqlite: sqliteAccent, mysql: mysqlAccent, mssql: mssqlAccent };

export async function openStore(address: string, hint = "Check PINPOINT_DATABASE_URL, and that the database is running."): Promise<Opened> {
  const named = nameAddress(address);
  if ("refused" in named) return { ok: false, words: named.refused };
  return named.kind === "mongodb" ? openMongo(named, hint) : openSql(named as Named & { kind: SqlKind }, hint);
}

export function unreachable(kind: StoreKind, where: string, error: unknown, hint: string): string {
  const said = (error as Error).message;
  const login = kind === "mssql" && /Login failed for user/i.test(said) ? " The database named in the address may not exist yet, or the user name or password is wrong." : "";
  const key =
    kind === "mysql" && /caching_sha2_password/i.test(said)
      ? ' MySQL 8 signs a user in over an encrypted connection: add ssl={"rejectUnauthorized":true} to the address (hosted MySQL services need it anyway), or, on a private network only, allowPublicKeyRetrieval=true.'
      : "";
  return `Pinpoint: cannot reach the database at ${where} (${said}).${login}${key} ${hint}`;
}

export function sqliteRefusal(where: string, said: string): string {
  const first = `Pinpoint: cannot open the SQLite file ${where} (${said}).`;
  if (/NODE_MODULE_VERSION/.test(said))
    return `${first} SQLite's driver was built for another version of Node.js. In the folder Pinpoint is installed in, run: npm rebuild better-sqlite3`;
  if (/bindings file|better_sqlite3\.node/.test(said))
    return `${first} SQLite's driver was installed without its compiled part: npm 12 skips that step unless it is allowed. In the folder Pinpoint is installed in, run: npm install-scripts approve better-sqlite3, then: npm rebuild better-sqlite3`;
  return first;
}

function connectSql(kind: SqlKind, target: string): { db: Db; close: () => Promise<void> } {
  switch (kind) {
    case "postgres":
      return connect(target);
    case "sqlite":
      fs.mkdirSync(path.dirname(target), { recursive: true });
      return connectSqlite(target);
    case "mysql":
      return connectMysql(target);
    case "mssql":
      return connectMssql(target);
  }
}

async function openSql({ kind, target, where }: Named & { kind: SqlKind }, hint: string): Promise<Opened> {
  if (kind === "postgres") {
    try {
      await checkReachable(target, hint);
    } catch (error) {
      return { ok: false, words: (error as Error).message };
    }
  }
  const { db, close } = connectSql(kind, target);
  const refuse = async (words: string): Promise<Opened> => {
    await close().catch(() => {});
    return { ok: false, words };
  };
  try {
    try {
      await sql`select 1`.execute(db);
    } catch (error) {
      return await refuse(kind === "sqlite" ? sqliteRefusal(where, (error as Error).message) : unreachable(kind, where, error, hint));
    }
    const accent = ACCENT[kind];
    const identity = await identifyDatabase(db, accent);
    if (identity.tooOld) return await refuse(refusal({ ...identity, missing: [identity.tooOld] })!);
    try {
      await migrateUp(db, kind);
    } catch (error) {
      if (error instanceof DataFromLaterVersion) return await refuse(error.message);
      throw error;
    }
    const store = new SqlStore(db, accent, close);
    const check = await store.checkDatabase();
    const refused = refusal(check);
    if (refused) return await refuse(refused);
    await store.fillPageGroups();
    await store.fillSearchWords();
    return { ok: true, kind, store, check };
  } catch (error) {
    await close().catch(() => {});
    throw error;
  }
}

async function openMongo({ target, where }: Named, hint: string): Promise<Opened> {
  let mongo;
  try {
    mongo = await connectMongo(target);
  } catch (error) {
    return { ok: false, words: unreachable("mongodb", where, error, hint) };
  }
  const { client, db, close } = mongo;
  const refuse = async (words: string): Promise<Opened> => {
    await close().catch(() => {});
    return { ok: false, words };
  };
  try {
    const identity = await identifyMongoDatabase(client, db);
    if (identity.tooOld) return await refuse(refusal({ ...identity, missing: [identity.tooOld] })!);
    const held = await db.collection<{ _id: string; data_version?: number }>("meta").findOne({ _id: "pinpoint" });
    if (held?.data_version !== undefined && held.data_version > MONGO_DATA_VERSION) {
      return await refuse(new DataFromLaterVersion(`data version ${held.data_version}`).message);
    }
    await setUpMongo(db);
    const store = new MongoStore(client, db, close);
    const check = await store.checkDatabase();
    const refused = refusal(check);
    if (refused) return await refuse(refused);
    await store.fillPageGroups();
    await store.fillSearchWords();
    return { ok: true, kind: "mongodb", store, check };
  } catch (error) {
    await close().catch(() => {});
    throw error;
  }
}
