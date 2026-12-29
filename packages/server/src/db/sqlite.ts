// SQLite through Kysely (D-126): the whole database is one file, opened by better-sqlite3 inside the
// server's own process. One connection does every query, one at a time (the queue below), so two
// changes always take turns: SQLite needs no row locks for that.
//
// SQLite keeps only text, numbers and blobs, so values are changed on the way in and out, here and
// nowhere else, and the store sees the same values as on Postgres:
//   in:  a time becomes its ISO text (UTC, milliseconds, "Z": it sorts in time order); true and
//        false become 1 and 0; a list becomes JSON text.
//   out: each column known to hold a time, a JSON document or list, or true/false is turned back.
import Database from "better-sqlite3";
import { Kysely, SqliteAdapter, SqliteDialect, type KyselyPlugin, type PluginTransformQueryArgs, type PluginTransformResultArgs, type QueryResult, type RootOperationNode, type UnknownRow } from "kysely";
import type { Database as Tables } from "./tables";

// Column names (as the store reads them, names given with "as" included) whose text is turned back.
const TIMES = new Set([
  "created_at",
  "updated_at",
  "expires_at",
  "used_at",
  "disabled_at",
  "live_since",
  "removed_at",
  "last_used_at",
  "ends_at",
  "turned_off_at",
  "cancelled_at",
  "built_at",
  "deployed_at",
  "ended_at",
  "made_at",
  "since",
  "last_comment_at",
  "claimed_at",
]);
const DOCUMENTS = new Set(["viewport", "app_context", "anchor", "code_location", "requests", "errors", "steps", "elements", "allowed_origins", "shared_folders", "page_names", "permissions", "role_permissions", "no_root"]);
const TRUE_OR_FALSE = new Set(["owner", "changed", "mixed"]);

function valueIn(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "boolean") return value ? 1 : 0;
  if (Array.isArray(value)) return JSON.stringify(value);
  return value;
}

function rowOut(row: UnknownRow): UnknownRow {
  const out: UnknownRow = {};
  for (const [key, value] of Object.entries(row)) {
    if (value === null || value === undefined) out[key] = value;
    else if (TIMES.has(key) && typeof value === "string") out[key] = new Date(value);
    else if (DOCUMENTS.has(key) && typeof value === "string") out[key] = JSON.parse(value);
    else if (TRUE_OR_FALSE.has(key) && typeof value === "number") out[key] = value !== 0;
    else out[key] = value;
  }
  return out;
}

const valuesOut: KyselyPlugin = {
  transformQuery: (args: PluginTransformQueryArgs): RootOperationNode => args.node,
  transformResult: async (args: PluginTransformResultArgs): Promise<QueryResult<UnknownRow>> => ({ ...args.result, rows: args.result.rows.map(rowOut) }),
};

// better-sqlite3 with each value changed on its way in.
function opened(file: string): Database.Database {
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");
  const prepare = db.prepare.bind(db);
  db.prepare = ((source: string) => {
    const statement = prepare(source);
    return new Proxy(statement, {
      get(target, name, receiver) {
        if (name === "all" || name === "run" || name === "iterate" || name === "get") {
          const original = Reflect.get(target, name, receiver) as (...args: unknown[]) => unknown;
          // Kysely passes the values as one list: change each value in it, not the list itself.
          return (params: unknown[] = []) => original.call(target, params.map(valueIn));
        }
        const value = Reflect.get(target, name, receiver);
        return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
  }) as typeof db.prepare;
  return db;
}

// The one connection is taken in turn, through a queue kept here rather than in Kysely, so the
// tests can count who is waiting: they use it to know two changes arrived while it was busy
// (sqlite-under-test.ts, holdComment). Kysely is told the dialect may share connections, so it
// keeps no queue of its own; this one lets one query or transaction at a time through.
class OneAtATimeAdapter extends SqliteAdapter {
  override get supportsMultipleConnections(): boolean {
    return true;
  }
}

class QueuedDialect extends SqliteDialect {
  waiting = 0;
  #busy = false;
  #queue: (() => void)[] = [];

  override createAdapter() {
    return new OneAtATimeAdapter();
  }

  override createDriver() {
    const driver = super.createDriver();
    const acquire = driver.acquireConnection.bind(driver);
    const release = driver.releaseConnection.bind(driver);
    driver.acquireConnection = async () => {
      if (this.#busy) {
        this.waiting += 1;
        await new Promise<void>((turn) => this.#queue.push(turn));
        this.waiting -= 1;
      }
      this.#busy = true;
      return acquire();
    };
    driver.releaseConnection = async (connection) => {
      await release(connection);
      const next = this.#queue.shift();
      if (next) next();
      else this.#busy = false;
    };
    return driver;
  }
}

export type SqliteConnection = { db: Kysely<Tables>; close: () => Promise<void>; waiting: () => number };

export function connectSqlite(file: string): SqliteConnection {
  const dialect = new QueuedDialect({ database: async () => opened(file) });
  const db = new Kysely<Tables>({ dialect, plugins: [valuesOut] });
  return { db, close: () => db.destroy(), waiting: () => dialect.waiting };
}
