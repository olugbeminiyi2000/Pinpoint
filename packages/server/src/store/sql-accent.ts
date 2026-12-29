// What one SQL database says its own way (D-125). Kysely writes most queries in each database's
// accent by itself; the few it cannot, because the databases really differ (reading inside a JSON
// document, a lock for one task, a list held in a column, which error means what), are gathered
// here, so the SQL store is written once and each database adds only its own small part.
// Postgres (M3 step 11, part 1), SQLite (part 2, D-126), MySQL (part 3, D-128), which TiDB also
// uses (D-129), and SQL Server (D-131).
import { sql, type Expression, type Kysely, type RawBuilder, type SqlBool, type Transaction } from "kysely";
import { withNamedLock } from "../db/mysql";
import type { Database } from "../db/tables";

export type Accent = {
  // Which language the database speaks, and so which driver and migrations it takes (D-130): a
  // look-alike speaks one of these (TiDB speaks MySQL's).
  family: "postgres" | "sqlite" | "mysql" | "mssql";
  // The database's own words for which program and version it is, read at start (store/start-check.ts).
  version(): RawBuilder<string>;
  // Whether the database locks single rows for a transaction ("for update"). SQLite does not: it
  // runs one change at a time, so a second change waits for the whole of the first.
  rowLocks: boolean;
  // The database's own clock, for "now" inside a query.
  now(): RawBuilder<Date>;
  // A minute before now: work is recorded at most once a minute (keys and widget tokens used).
  minuteAgo(): RawBuilder<Date>;
  // `days` days before the given time, `days` being a column.
  daysBefore(at: Date, days: string): RawBuilder<Date>;
  // A JSON document written into a column.
  json(value: unknown): string;
  // The text at a path inside a JSON column, null when it is not there: ("code_location", "leading", "file").
  jsonText(column: string, ...path: string[]): RawBuilder<string | null>;
  // Whether any place inside a comment's code places is the file, or inside the folder, it names.
  placeIn(column: string, file: string): RawBuilder<SqlBool>;
  // Whether the text in the column starts with the given text (a page path and what follows it).
  startsWith(column: string, start: string): RawBuilder<SqlBool>;
  // Whether a list column holds the word.
  listHas(column: string, word: string): RawBuilder<SqlBool>;
  // How many words a list column holds.
  listLength(column: string): RawBuilder<number>;
  // "Ada's agent" from the person's whole name, when the work was done through a key (11.6).
  agentName(name: Expression<string>): RawBuilder<string>;
  // How "add this row unless one with the same unique value is there" is said: Postgres and SQLite
  // say "on conflict", MySQL "on duplicate key"; SQL Server has no words for it, so the row is tried
  // and a refusal for a unique rule caught (sql-store.ts, addUnlessThere and addOrUpdate).
  clash: "on_conflict" | "on_duplicate_key" | "try";
  // The most values one query may carry: many rows at once are sent in slices under it.
  mostValues: number;
  // Runs the first setup in a transaction of its own, while no other first setup runs: a second
  // one waits until the first has ended and its Owner can be seen.
  firstSetupAlone<T>(db: Kysely<Database>, work: (tx: Transaction<Database>) => Promise<T>): Promise<T>;
  // The unique rule a failed write broke ("" when the database does not say which), or null.
  brokenUnique(error: unknown): string | null;
  // Whether a failed delete was refused because rows elsewhere still point at the row.
  brokenForeignKey(error: unknown): boolean;
};

// Postgres's error, found on the error itself or on what caused it.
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
  // A lock Postgres lets go of by itself when the transaction ends.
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

// SQLite's error, as better-sqlite3 gives it: the code names the rule broken, the message its columns.
function sqliteError(error: unknown, code: string): { message?: string } | null {
  for (let e = error as { code?: string; cause?: unknown } | undefined; e; e = e.cause as typeof e) {
    if (e.code === code) return e as { message?: string };
  }
  return null;
}

// SQLite names the columns of a broken unique rule, not the rule: these are the rules the store asks
// about by name, with their columns (migrations/sqlite/0000_init.sql).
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

// The shape JavaScript's toISOString writes, which every time in a SQLite database has.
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
  // One change at a time already: a second setup waits for the first one's transaction to end.
  firstSetupAlone: (db, work) => db.transaction().execute(work),
  brokenUnique: (error) => {
    const found = sqliteError(error, "SQLITE_CONSTRAINT_UNIQUE") ?? sqliteError(error, "SQLITE_CONSTRAINT_PRIMARYKEY");
    if (!found) return null;
    const columns = /constraint failed: (.*)$/.exec(found.message ?? "")?.[1] ?? "";
    return SQLITE_UNIQUE[columns] ?? "";
  },
  brokenForeignKey: (error) => sqliteError(error, "SQLITE_CONSTRAINT_FOREIGNKEY") !== null,
};

// MySQL's error, as mysql2 gives it: a number for the kind, and the rule's name in the message.
function mysqlError(error: unknown, ...numbers: number[]): { message?: string } | null {
  for (let e = error as { errno?: number; cause?: unknown } | undefined; e; e = e.cause as typeof e) {
    if (e.errno !== undefined && numbers.includes(e.errno)) return e as { message?: string };
  }
  return null;
}

// Text matched as itself by json_search, which reads % and _ as "anything": they are escaped.
const asItself = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

// A JSON value as text, null when it is missing. (A file in Pinpoint's documents is text or missing,
// never JSON's null, which json_unquote would give as the text "null".)
const jsonValueText = (found: RawBuilder<unknown>) => sql<string | null>`json_unquote(${found})`;

export const mysqlAccent: Accent = {
  family: "mysql",
  version: () => sql<string>`version()`,
  rowLocks: true,
  // Every connection's clock is in UTC (db/mysql.ts); utc_timestamp is UTC whatever it is set to.
  now: () => sql<Date>`utc_timestamp(3)`,
  minuteAgo: () => sql<Date>`utc_timestamp(3) - interval 1 minute`,
  daysBefore: (at, days) => sql<Date>`cast(${at} as datetime(3)) - interval ${sql.ref(days)} day`,
  json: (value) => JSON.stringify(value),
  jsonText: (column, ...path) => jsonValueText(sql`json_extract(${sql.ref(column)}, ${sql.lit(`$.${path.join(".")}`)})`),
  // A "file" anywhere in the document that is the file, or starts with the folder and a slash.
  placeIn: (column, file) =>
    sql<SqlBool>`(json_search(${sql.ref(column)}, 'one', ${asItself(file)}, null, '$**.file') is not null or json_search(${sql.ref(column)}, 'one', ${`${asItself(`${file}/`)}%`}, null, '$**.file') is not null)`,
  startsWith: (column, start) => sql<SqlBool>`left(${sql.ref(column)}, char_length(${start})) = ${start}`,
  listHas: (column, word) => sql<SqlBool>`json_contains(${sql.ref(column)}, json_quote(${word}))`,
  listLength: (column) => sql<number>`json_length(${sql.ref(column)})`,
  agentName: (name) => sql<string>`concat(substring_index(${name}, ' ', 1), ${"'s agent"})`,
  clash: "on_duplicate_key",
  mostValues: 65_535,
  // MySQL's named lock belongs to the connection, not the transaction, and is let go of by hand.
  // It is let go of only after the transaction has ended, so a second setup that gets it next sees
  // the first one's Owner.
  firstSetupAlone: (db, work) => db.connection().execute((one) => withNamedLock(one, "pinpoint:first-owner", 30, () => one.transaction().execute(work))),
  // 1062: a duplicate entry, "... for key 'comment.comment_project_client'".
  brokenUnique: (error) => {
    const found = mysqlError(error, 1062);
    if (!found) return null;
    return /for key '(?:[^'.]*\.)?([^'.]+)'/.exec(found.message ?? "")?.[1] ?? "";
  },
  // 1451: rows elsewhere still point at the one being deleted; 1452: the row pointed at is not there.
  brokenForeignKey: (error) => mysqlError(error, 1451, 1452) !== null,
};

// SQL Server's error, as tedious gives it: a number for the kind, and the rule's name in the message.
// Kysely hands on several errors at once as a list.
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

// Every text column compares exactly, letter case included (migrations/mssql/0000_init.sql), and
// text read out of one (json_value, openjson, left) keeps the column's way of comparing, so nothing
// here needs to say it again: measured on SQL Server 2025 with the database itself comparing
// without letter case (D-131).

// Whether the text starts with the start: its first characters, as many as the start has
// (datalength counts two bytes a character, and, unlike len, counts spaces at the end too).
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
  // The code places are the leading one, the one it was drawn at, and each it was used at
  // (shared/comment/code-location-schema.ts): each one's file is the file, or starts with the folder
  // and a slash.
  placeIn: (column, file) => {
    const files = sql`(select json_value(${sql.ref(column)}, '$.leading.file') as f union all select json_value(${sql.ref(column)}, '$.drawn_at.file') union all select json_value(u.[value], '$.file') from openjson(${sql.ref(column)}, '$.used_at') as u)`;
    return sql<SqlBool>`exists (select 1 from ${files} as places where places.f = ${file} or ${begins(sql`places.f`, `${file}/`)})`;
  },
  startsWith: (column, start) => begins(sql.ref(column), start),
  listHas: (column, word) => sql<SqlBool>`exists (select 1 from openjson(${sql.ref(column)}) as l where l.[value] = ${word})`,
  listLength: (column) => sql<number>`(select count(*) from openjson(${sql.ref(column)}))`,
  agentName: (name) => sql<string>`concat(left(${name}, charindex(' ', concat(${name}, ' ')) - 1), ${"'s agent"})`,
  clash: "try",
  // Each value is one of at most 2100; a few are left for what a query adds besides its rows.
  mostValues: 2_000,
  // An application lock held by the transaction, let go of by SQL Server when the transaction ends.
  // It answers 0 or 1 when it was given, and below 0 when it was not (waited 30 seconds, say).
  firstSetupAlone: (db, work) =>
    db.transaction().execute(async (tx) => {
      const { rows } = await sql<{ got: number }>`declare @got int; exec @got = sp_getapplock @Resource = N'pinpoint:first-owner', @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 30000; select @got as got`.execute(tx);
      if (Number(rows[0]?.got) < 0) throw new Error(`Pinpoint: "pinpoint:first-owner" was held by someone else for 30 seconds.`);
      return work(tx);
    }),
  // 2627: "Violation of UNIQUE KEY constraint 'x'" (or PRIMARY KEY); 2601: "... with unique index 'x'".
  brokenUnique: (error) => {
    const found = mssqlError(error, 2627, 2601);
    if (!found) return null;
    return /(?:constraint|unique index) '([^']+)'/.exec(found.message ?? "")?.[1] ?? "";
  },
  // 547 is any rule a change broke: only those naming a row elsewhere are foreign keys.
  brokenForeignKey: (error) => /\b(FOREIGN KEY|REFERENCE) constraint\b/.test(mssqlError(error, 547)?.message ?? ""),
};
