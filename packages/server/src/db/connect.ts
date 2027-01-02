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

export type SqlKind = "postgres" | "sqlite" | "mysql" | "mssql";
const migrationsFolder = (kind: SqlKind) => path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "migrations", kind);

const BIGINT = 20;
const types = {
  getTypeParser: ((oid: number, format?: "text" | "binary") =>
    oid === BIGINT ? (value: string) => Number(value) : pg.types.getTypeParser(oid, format)) as typeof pg.types.getTypeParser,
};

export function connect(url: string, max = 10): Connection {
  const pool = new pg.Pool({ connectionString: url, max, types });
  pool.on("error", () => {});
  const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
  return { db, close: () => db.destroy() };
}

export async function migrateUp(db: Db, kind: SqlKind = "postgres"): Promise<void> {
  if (kind === "mysql") return db.connection().execute((one) => withNamedLock(one, "pinpoint:migrations", 600, () => migrateToLatest(db, kind)));
  return migrateToLatest(db, kind);
}

async function migrateToLatest(db: Db, kind: SqlKind): Promise<void> {
  const migrator = new Migrator({ db, provider: { getMigrations: async () => migrationsOf(kind) } });
  const { error } = await migrator.migrateToLatest();
  if (error instanceof Error) {
    const later = /previously executed migration (\S+) is missing/.exec(error.message);
    throw later ? new DataFromLaterVersion(`migration ${later[1]}`) : error;
  }
  if (error) throw new Error(`Pinpoint: the database could not be brought up to date (${String(error)}).`);
}

export class DataFromLaterVersion extends Error {
  constructor(what: string) {
    super(
      `Pinpoint cannot start on this database: a later version of Pinpoint has brought its data up to date (${what}, which this version does not know). Start that version of Pinpoint or a later one; this one would not read the data rightly.`,
    );
  }
}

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

async function ranByDrizzle(trx: Kysely<unknown>): Promise<number> {
  const { rows } = await sql<{ n: number }>`select count(*)::int as n from information_schema.tables where table_schema = 'drizzle' and table_name = '__drizzle_migrations'`.execute(trx);
  if (!rows[0]?.n) return 0;
  const ran = await sql<{ n: number }>`select count(*)::int as n from drizzle.__drizzle_migrations`.execute(trx);
  return ran.rows[0]?.n ?? 0;
}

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
