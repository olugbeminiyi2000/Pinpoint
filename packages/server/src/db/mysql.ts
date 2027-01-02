import { Kysely, MysqlDialect, sql, type MysqlPool } from "kysely";
import mysql from "mysql2";
import type { Database } from "./tables";

export type MysqlConnection = { db: Kysely<Database>; close: () => Promise<void> };

const SENDS_LISTS_AS_JSON = Symbol("pinpoint: sends lists as JSON");

function valueIn(value: unknown): unknown {
  return Array.isArray(value) ? JSON.stringify(value) : value;
}

function listsAsJson(connection: mysql.PoolConnection): mysql.PoolConnection {
  const marked = connection as mysql.PoolConnection & { [SENDS_LISTS_AS_JSON]?: true };
  if (marked[SENDS_LISTS_AS_JSON]) return connection;
  const query = connection.query.bind(connection) as (...args: unknown[]) => unknown;
  (connection as unknown as { query: (...args: unknown[]) => unknown }).query = (text: unknown, values: unknown, ...rest: unknown[]) =>
    Array.isArray(values) ? query(text, values.map(valueIn), ...rest) : query(text, values, ...rest);
  marked[SENDS_LISTS_AS_JSON] = true;
  return connection;
}

export function connectMysql(url: string, max = 10): MysqlConnection {
  const pool = mysql.createPool({
    uri: url,
    connectionLimit: max,
    timezone: "Z",
    flags: ["-FOUND_ROWS"],
    typeCast: (field, next) => {
      if (field.type === "TINY" && field.length === 1) {
        const text = field.string();
        return text === null ? null : text === "1";
      }
      return next();
    },
  });
  const wrapped: MysqlPool = {
    getConnection: (callback) => pool.getConnection((error, connection) => callback(error, connection ? listsAsJson(connection) : connection)),
    end: (callback) => pool.end(callback),
  };
  const db = new Kysely<Database>({
    dialect: new MysqlDialect({
      pool: wrapped,
      onCreateConnection: async (connection) => {
        await connection.executeQuery(sql`set session time_zone = '+00:00', session transaction_isolation = 'READ-COMMITTED'`.compile(db));
      },
    }),
  });
  return { db, close: () => db.destroy() };
}

export async function withNamedLock<T>(one: Kysely<Database>, name: string, seconds: number, work: () => Promise<T>): Promise<T> {
  const until = Date.now() + seconds * 1000;
  for (;;) {
    const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
    try {
      const { rows } = await sql<{ got: number | null }>`select get_lock(${name}, ${left}) as got`.execute(one);
      if (Number(rows[0]?.got) !== 1) throw new Error(`Pinpoint: "${name}" was held by someone else for ${seconds} seconds.`);
      break;
    } catch (error) {
      if (!turnedAway(error) || Date.now() >= until) throw error;
      await new Promise((done) => setTimeout(done, 5 + Math.random() * 45));
    }
  }
  try {
    return await work();
  } finally {
    await sql`select release_lock(${name})`.execute(one);
  }
}

function turnedAway(error: unknown): boolean {
  const e = error as { errno?: number; message?: string } | undefined;
  return e?.errno === 1105 && /pessimistic lock retry limit reached/.test(e.message ?? "");
}
