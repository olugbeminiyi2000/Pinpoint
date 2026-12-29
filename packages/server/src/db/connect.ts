// One connection pool to the database, and the migrations that bring its tables up to date. The
// SQL store reads and writes through Kysely (D-125), which writes each query in the accent of the
// database it is connected to: Postgres here, SQLite (db/sqlite.ts, D-126), MySQL (db/mysql.ts,
// D-128) and SQL Server (db/mssql.ts, D-131). Which one the server opens is said by the address in
// its setting (store/open-store.ts, D-134).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Kysely, PostgresDialect, sql } from "kysely";
import { Migrator, type Migration } from "kysely/migration";
import pg from "pg";
import { withNamedLock } from "./mysql";
import type { Database } from "./tables";

export type Db = Kysely<Database>;

export type Connection = { db: Db; close: () => Promise<void> };

// The migrations of each SQL database, one folder each (D-126).
export type SqlKind = "postgres" | "sqlite" | "mysql" | "mssql";
const migrationsFolder = (kind: SqlKind) => path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "migrations", kind);

// Postgres sends big whole numbers (bigint, and every count) as text, because JavaScript numbers
// cannot hold them all. Pinpoint's never pass 2^53 (sizes in bytes, counts, the record's order), so
// they are read as numbers. Only for this pool: other code in the same process is not changed.
const BIGINT = 20;
const types = {
  getTypeParser: ((oid: number, format?: "text" | "binary") =>
    oid === BIGINT ? (value: string) => Number(value) : pg.types.getTypeParser(oid, format)) as typeof pg.types.getTypeParser,
};

export function connect(url: string, max = 10): Connection {
  const pool = new pg.Pool({ connectionString: url, max, types });
  // A connection the database closes while it waits in the pool (a restart, a dropped test
  // database) is replaced on the next query. Without a listener its error would stop the server.
  pool.on("error", () => {});
  const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
  return { db, close: () => db.destroy() };
}

// Runs every migration not yet run, in order, and records each in kysely_migration.
//
// Before D-125 the migrations were run by Drizzle, which recorded them in its own table
// (drizzle.__drizzle_migrations), in the same order and from the same files. A database it set up
// is taken over as it is: the migrations it already ran are recorded as done without running again.
//
// On MySQL (and TiDB) Pinpoint's own named lock is taken around it, so servers bringing databases up
// to date at the same moment take turns: Kysely's lock has one name for the whole database server,
// and TiDB turns away some of five or more waiting for it (D-129). The lock is held on a connection
// of its own, so the pool needs at least two.
export async function migrateUp(db: Db, kind: SqlKind = "postgres"): Promise<void> {
  if (kind === "mysql") return db.connection().execute((one) => withNamedLock(one, "pinpoint:migrations", 600, () => migrateToLatest(db, kind)));
  return migrateToLatest(db, kind);
}

async function migrateToLatest(db: Db, kind: SqlKind): Promise<void> {
  const migrator = new Migrator({ db, provider: { getMigrations: async () => migrationsOf(kind) } });
  const { error } = await migrator.migrateToLatest();
  if (error instanceof Error) {
    // A migration this version does not have was run: a later version of Pinpoint set the data up.
    const later = /previously executed migration (\S+) is missing/.exec(error.message);
    throw later ? new DataFromLaterVersion(`migration ${later[1]}`) : error;
  }
  if (error) throw new Error(`Pinpoint: the database could not be brought up to date (${String(error)}).`);
}

// The data was set up by a later version of Pinpoint than this one: it is left as it is, not changed back.
export class DataFromLaterVersion extends Error {
  constructor(what: string) {
    super(
      `Pinpoint cannot start on this database: a later version of Pinpoint has brought its data up to date (${what}, which this version does not know). Start that version of Pinpoint or a later one; this one would not read the data rightly.`,
    );
  }
}

// Each SQL file in migrations/<kind>, by its name. A file holds one or more statements, split
// where the file says "--> statement-breakpoint". Only Postgres databases were ever set up by Drizzle.
function migrationsOf(kind: SqlKind): Record<string, Migration> {
  const folder = migrationsFolder(kind);
  const files = fs.readdirSync(folder).filter((f) => f.endsWith(".sql")).sort();
  return Object.fromEntries(
    files.map((file, index) => [
      file.replace(/\.sql$/, ""),
      {
        async up(trx: Kysely<unknown>) {
          if (kind === "postgres" && index < (await ranByDrizzle(trx))) return;
          const text = fs.readFileSync(path.join(folder, file), "utf8");
          for (const statement of text.split("--> statement-breakpoint")) {
            if (statement.trim()) await sql.raw(statement).execute(trx);
          }
        },
      } satisfies Migration,
    ]),
  );
}

// How many migrations Drizzle ran on this database before D-125: 0 when it never did.
async function ranByDrizzle(trx: Kysely<unknown>): Promise<number> {
  const { rows } = await sql<{ n: number }>`select count(*)::int as n from information_schema.tables where table_schema = 'drizzle' and table_name = '__drizzle_migrations'`.execute(trx);
  if (!rows[0]?.n) return 0;
  const ran = await sql<{ n: number }>`select count(*)::int as n from drizzle.__drizzle_migrations`.execute(trx);
  return ran.rows[0]?.n ?? 0;
}

// A plain message when the database cannot be reached, instead of a socket error.
export async function checkReachable(url: string, hint = 'Start it with "npm run db:up".'): Promise<void> {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 5000 });
  client.on("error", () => {});
  try {
    await client.connect();
    await client.query("select 1");
  } catch (error) {
    const where = new URL(url).host;
    throw new Error(`Pinpoint: cannot reach the database at ${where} (${(error as Error).message}). ${hint}`);
  } finally {
    await client.end().catch(() => {});
  }
}
