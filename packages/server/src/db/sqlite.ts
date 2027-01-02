import Database from "better-sqlite3";
import { Kysely, SqliteAdapter, SqliteDialect, type KyselyPlugin, type PluginTransformQueryArgs, type PluginTransformResultArgs, type QueryResult, type RootOperationNode, type UnknownRow } from "kysely";
import type { Database as Tables } from "./tables";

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
          return (params: unknown[] = []) => original.call(target, params.map(valueIn));
        }
        const value = Reflect.get(target, name, receiver);
        return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
  }) as typeof db.prepare;
  return db;
}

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
