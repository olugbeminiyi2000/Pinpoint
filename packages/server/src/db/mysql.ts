// MySQL through Kysely (D-128), with the mysql2 driver. MySQL is told to behave as Postgres does
// where the store relies on it, on every connection it opens:
//   - its clock in UTC, and every time read and written in UTC (`timezone: "Z"`);
//   - READ COMMITTED: each statement sees what other transactions have saved by then, as Postgres
//     does (MySQL's own default would keep showing a transaction what it saw first);
//   - a change's count is the rows it really changed, not the rows it found (no FOUND_ROWS), so "add
//     unless it is there" says 0 when the row was there already (sql-store.ts, unlessThere);
//   - tinyint(1) read as true and false. (Sums come back as text; the store makes them numbers.)
// MySQL keeps lists in JSON columns, so a list is sent as JSON text: mysql2 would otherwise spread a
// list into several values. JSON columns come back already read by mysql2.
//
// TiDB speaks MySQL's language with an engine of its own, so it is reached through this same
// connection and the same store (D-129); where it behaves differently, as with the named lock
// below, the code here works the same way on both.
import { Kysely, MysqlDialect, sql, type MysqlPool } from "kysely";
import mysql from "mysql2";
import type { Database } from "./tables";

export type MysqlConnection = { db: Kysely<Database>; close: () => Promise<void> };

const SENDS_LISTS_AS_JSON = Symbol("pinpoint: sends lists as JSON");

function valueIn(value: unknown): unknown {
  return Array.isArray(value) ? JSON.stringify(value) : value;
}

// Changes each value on its way in. Each connection is changed once, when the pool first gives it.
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

// Runs `work` while this connection holds MySQL's named lock: anyone else asking for the same name,
// on any connection to the database server, waits until it is let go of, for at most `seconds`.
// The lock belongs to the connection, not to a transaction, so it is let go of by hand at the end.
//
// MySQL makes everyone asking wait in line. TiDB lets only a few wait: with five or more asking at
// once, some are turned away with "pessimistic lock retry limit reached" (error 1105, measured on
// TiDB v8.5.3, D-129), and never two hold it at once. Those ask again after a short, random pause
// until the time allowed has passed, so on both databases a caller waits its turn.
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

// TiDB's "ask again": too many waited for the same lock at once.
function turnedAway(error: unknown): boolean {
  const e = error as { errno?: number; message?: string } | undefined;
  return e?.errno === 1105 && /pessimistic lock retry limit reached/.test(e.message ?? "");
}
