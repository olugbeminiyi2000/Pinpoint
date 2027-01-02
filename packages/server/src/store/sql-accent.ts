import { sql, type Expression, type Kysely, type RawBuilder, type SqlBool, type Transaction } from "kysely";
import { withNamedLock } from "../db/mysql";
import type { Database } from "../db/tables";

export type Accent = {
  family: "postgres" | "sqlite" | "mysql" | "mssql";
  version(): RawBuilder<string>;
  rowLocks: boolean;
  now(): RawBuilder<Date>;
  minuteAgo(): RawBuilder<Date>;
  daysBefore(at: Date, days: string): RawBuilder<Date>;
  json(value: unknown): string;
  jsonText(column: string, ...path: string[]): RawBuilder<string | null>;
  placeIn(column: string, file: string): RawBuilder<SqlBool>;
  startsWith(column: string, start: string): RawBuilder<SqlBool>;
  listHas(column: string, word: string): RawBuilder<SqlBool>;
  listLength(column: string): RawBuilder<number>;
  agentName(name: Expression<string>): RawBuilder<string>;
  clash: "on_conflict" | "on_duplicate_key" | "try";
  mostValues: number;
  firstSetupAlone<T>(db: Kysely<Database>, work: (tx: Transaction<Database>) => Promise<T>): Promise<T>;
  brokenUnique(error: unknown): string | null;
  brokenForeignKey(error: unknown): boolean;
};

function postgresCode(error: unknown, code: string): { constraint?: string; constraint_name?: string } | null {
  for (let e = error as { code?: string; cause?: unknown } | undefined; e; e = e.cause as typeof e) {
    if (e.code === code) return e as { constraint?: string };
  }
  return null;
}

export const postgresAccent: Accent = {
  family: "postgres",
  version: () => sql<string>`version()`,
  rowLocks: true,
  now: () => sql<Date>`now()`,
  minuteAgo: () => sql<Date>`now() - interval '1 minute'`,
  daysBefore: (at, days) => sql<Date>`${at.toISOString()}::timestamptz - make_interval(days => ${sql.ref(days)})`,
  json: (value) => JSON.stringify(value),
  jsonText: (column, ...path) => {
    const steps = path.map((step, i) => (i === path.length - 1 ? sql`->>${sql.lit(step)}` : sql`->${sql.lit(step)}`));
    return sql<string | null>`${sql.ref(column)}${sql.join(steps, sql``)}`;
  },
  placeIn: (column, file) =>
    sql<SqlBool>`jsonb_path_exists(${sql.ref(column)}, '$.** ? (@.file == $f || @.file starts with $d)', jsonb_build_object('f', ${file}::text, 'd', ${`${file}/`}::text))`,
  startsWith: (column, start) => sql<SqlBool>`substr(${sql.ref(column)}, 1, length(${start}::text)) = ${start}::text`,
  listHas: (column, word) => sql<SqlBool>`${word} = any(${sql.ref(column)})`,
  listLength: (column) => sql<number>`cardinality(${sql.ref(column)})`,
  agentName: (name) => sql<string>`split_part(${name}, ' ', 1) || ${"'s agent"}`,
  clash: "on_conflict",
  mostValues: 65_535,
  firstSetupAlone: (db, work) =>
    db.transaction().execute(async (tx) => {
      await sql`select pg_advisory_xact_lock(hashtext('pinpoint:first-owner'))`.execute(tx);
      return work(tx);
    }),
  brokenUnique: (error) => {
    const found = postgresCode(error, "23505");
    return found ? (found.constraint ?? found.constraint_name ?? "") : null;
  },
  brokenForeignKey: (error) => postgresCode(error, "23503") !== null,
};

function sqliteError(error: unknown, code: string): { message?: string } | null {
  for (let e = error as { code?: string; cause?: unknown } | undefined; e; e = e.cause as typeof e) {
    if (e.code === code) return e as { message?: string };
  }
  return null;
}

const SQLITE_UNIQUE: Record<string, string> = {
  "comment.project_id, comment.client_id": "comment_project_client",
  "comment.project_id, comment.number": "comment_project_number",
  "role.project_id, role.name": "role_project_name",
  "role.project_id, role.key": "role_project_key",
  "membership.project_id, membership.person_id": "membership_project_person",
  "environment.project_id, environment.name": "environment_project_name",
  "picture.comment_id, picture.kind": "picture_comment_kind",
  "build.project_id, build.commit": "build_project_commit",
};

const SQLITE_TIME = "'%Y-%m-%dT%H:%M:%fZ'";

export const sqliteAccent: Accent = {
  family: "sqlite",
  version: () => sql<string>`sqlite_version()`,
  rowLocks: false,
  now: () => sql<Date>`strftime(${sql.raw(SQLITE_TIME)}, 'now')`,
  minuteAgo: () => sql<Date>`strftime(${sql.raw(SQLITE_TIME)}, 'now', '-1 minute')`,
  daysBefore: (at, days) => sql<Date>`strftime(${sql.raw(SQLITE_TIME)}, ${at.toISOString()}, '-' || ${sql.ref(days)} || ' days')`,
  json: (value) => JSON.stringify(value),
  jsonText: (column, ...path) => sql<string | null>`json_extract(${sql.ref(column)}, ${sql.lit(`$.${path.join(".")}`)})`,
  placeIn: (column, file) =>
    sql<SqlBool>`exists (select 1 from json_tree(${sql.ref(column)}) where key = 'file' and type = 'text' and (atom = ${file} or substr(atom, 1, length(${`${file}/`})) = ${`${file}/`}))`,
  startsWith: (column, start) => sql<SqlBool>`substr(${sql.ref(column)}, 1, length(${start})) = ${start}`,
  listHas: (column, word) => sql<SqlBool>`exists (select 1 from json_each(${sql.ref(column)}) where value = ${word})`,
  listLength: (column) => sql<number>`json_array_length(${sql.ref(column)})`,
  agentName: (name) => sql<string>`(case when instr(${name}, ' ') > 0 then substr(${name}, 1, instr(${name}, ' ') - 1) else ${name} end) || ${"'s agent"}`,
  clash: "on_conflict",
  mostValues: 32_766,
  firstSetupAlone: (db, work) => db.transaction().execute(work),
  brokenUnique: (error) => {
    const found = sqliteError(error, "SQLITE_CONSTRAINT_UNIQUE") ?? sqliteError(error, "SQLITE_CONSTRAINT_PRIMARYKEY");
    if (!found) return null;
    const columns = /constraint failed: (.*)$/.exec(found.message ?? "")?.[1] ?? "";
    return SQLITE_UNIQUE[columns] ?? "";
  },
  brokenForeignKey: (error) => sqliteError(error, "SQLITE_CONSTRAINT_FOREIGNKEY") !== null,
};

function mysqlError(error: unknown, ...numbers: number[]): { message?: string } | null {
  for (let e = error as { errno?: number; cause?: unknown } | undefined; e; e = e.cause as typeof e) {
    if (e.errno !== undefined && numbers.includes(e.errno)) return e as { message?: string };
  }
  return null;
}

const asItself = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

const jsonValueText = (found: RawBuilder<unknown>) => sql<string | null>`json_unquote(${found})`;

export const mysqlAccent: Accent = {
  family: "mysql",
  version: () => sql<string>`version()`,
  rowLocks: true,
  now: () => sql<Date>`utc_timestamp(3)`,
  minuteAgo: () => sql<Date>`utc_timestamp(3) - interval 1 minute`,
  daysBefore: (at, days) => sql<Date>`cast(${at} as datetime(3)) - interval ${sql.ref(days)} day`,
  json: (value) => JSON.stringify(value),
  jsonText: (column, ...path) => jsonValueText(sql`json_extract(${sql.ref(column)}, ${sql.lit(`$.${path.join(".")}`)})`),
  placeIn: (column, file) =>
    sql<SqlBool>`(json_search(${sql.ref(column)}, 'one', ${asItself(file)}, null, '$**.file') is not null or json_search(${sql.ref(column)}, 'one', ${`${asItself(`${file}/`)}%`}, null, '$**.file') is not null)`,
  startsWith: (column, start) => sql<SqlBool>`left(${sql.ref(column)}, char_length(${start})) = ${start}`,
  listHas: (column, word) => sql<SqlBool>`json_contains(${sql.ref(column)}, json_quote(${word}))`,
  listLength: (column) => sql<number>`json_length(${sql.ref(column)})`,
  agentName: (name) => sql<string>`concat(substring_index(${name}, ' ', 1), ${"'s agent"})`,
  clash: "on_duplicate_key",
  mostValues: 65_535,
  firstSetupAlone: (db, work) => db.connection().execute((one) => withNamedLock(one, "pinpoint:first-owner", 30, () => one.transaction().execute(work))),
  brokenUnique: (error) => {
    const found = mysqlError(error, 1062);
    if (!found) return null;
    return /for key '(?:[^'.]*\.)?([^'.]+)'/.exec(found.message ?? "")?.[1] ?? "";
  },
  brokenForeignKey: (error) => mysqlError(error, 1451, 1452) !== null,
};

function mssqlError(error: unknown, ...numbers: number[]): { message?: string } | null {
  if (Array.isArray(error)) {
    for (const one of error) {
      const found = mssqlError(one, ...numbers);
      if (found) return found;
    }
    return null;
  }
  for (let e = error as { number?: number; cause?: unknown; errors?: unknown } | undefined; e; e = e.cause as typeof e) {
    if (e.number !== undefined && numbers.includes(e.number)) return e as { message?: string };
    if (Array.isArray(e.errors)) return mssqlError(e.errors, ...numbers);
  }
  return null;
}

const begins = (text: RawBuilder<unknown>, start: string) => sql<SqlBool>`left(${text}, datalength(${start}) / 2) = ${start}`;

export const mssqlAccent: Accent = {
  family: "mssql",
  version: () => sql<string>`@@version`,
  rowLocks: true,
  now: () => sql<Date>`sysutcdatetime()`,
  minuteAgo: () => sql<Date>`dateadd(minute, -1, sysutcdatetime())`,
  daysBefore: (at, days) => sql<Date>`dateadd(day, -${sql.ref(days)}, cast(${at} as datetime2(3)))`,
  json: (value) => JSON.stringify(value),
  jsonText: (column, ...path) => sql<string | null>`json_value(${sql.ref(column)}, ${sql.lit(`$.${path.join(".")}`)})`,
  placeIn: (column, file) => {
    const files = sql`(select json_value(${sql.ref(column)}, '$.leading.file') as f union all select json_value(${sql.ref(column)}, '$.drawn_at.file') union all select json_value(u.[value], '$.file') from openjson(${sql.ref(column)}, '$.used_at') as u)`;
    return sql<SqlBool>`exists (select 1 from ${files} as places where places.f = ${file} or ${begins(sql`places.f`, `${file}/`)})`;
  },
  startsWith: (column, start) => begins(sql.ref(column), start),
  listHas: (column, word) => sql<SqlBool>`exists (select 1 from openjson(${sql.ref(column)}) as l where l.[value] = ${word})`,
  listLength: (column) => sql<number>`(select count(*) from openjson(${sql.ref(column)}))`,
  agentName: (name) => sql<string>`concat(left(${name}, charindex(' ', concat(${name}, ' ')) - 1), ${"'s agent"})`,
  clash: "try",
  mostValues: 2_000,
  firstSetupAlone: (db, work) =>
    db.transaction().execute(async (tx) => {
      const { rows } = await sql<{ got: number }>`declare @got int; exec @got = sp_getapplock @Resource = N'pinpoint:first-owner', @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 30000; select @got as got`.execute(tx);
      if (Number(rows[0]?.got) < 0) throw new Error(`Pinpoint: "pinpoint:first-owner" was held by someone else for 30 seconds.`);
      return work(tx);
    }),
  brokenUnique: (error) => {
    const found = mssqlError(error, 2627, 2601);
    if (!found) return null;
    return /(?:constraint|unique index) '([^']+)'/.exec(found.message ?? "")?.[1] ?? "";
  },
  brokenForeignKey: (error) => /\b(FOREIGN KEY|REFERENCE) constraint\b/.test(mssqlError(error, 547)?.message ?? ""),
};
