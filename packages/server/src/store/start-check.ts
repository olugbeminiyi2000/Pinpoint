// The start check (D-127, D-130): which database the server is connected to, and whether it does
// what the store relies on. Pinpoint is tested on PostgreSQL, SQLite, MySQL and SQL Server, and on
// TiDB, a look-alike that speaks MySQL's language; anyone may point it at another database that
// speaks one of those languages (MariaDB, CockroachDB, Azure SQL, ...), and this is how it finds
// out, at start, whether
// that database will keep comments safe. It tries each thing on Pinpoint's own tables, inside
// transactions it then cancels, and names in plain words what is missing.
//
// It runs in two parts: which database and version, before the migrations (a version too old to
// take them is refused with a plain message, not the migration's own error); and what it does,
// after them, as the tries use Pinpoint's tables.
import { randomUUID } from "node:crypto";
import { sql, type Kysely, type RawBuilder, type SqlBool, type Transaction } from "kysely";
import type { Database } from "../db/tables";
import type { Accent } from "./sql-accent";
import type { DatabaseCheck, DatabaseGroup } from "./store";

export type Identity = { name: string; version: string; group: DatabaseGroup; tooOld: string | null };

type Db = Kysely<Database>;

// The oldest version of each tested program with everything Pinpoint's tables and queries use:
// PostgreSQL 13 makes ids by itself (gen_random_uuid); MySQL 8.0.13 takes a default worked out
// when a row is added (an id, an empty list); SQLite 3.33 changes rows from another table's
// (UPDATE ... FROM, migration 0001); SQL Server 2016 (13.0) reads inside JSON text (openjson,
// json_value). A look-alike counts as tested only from the version its round ran (D-127); an older
// one is checked like any other database.
const LEAST = { PostgreSQL: [13], MySQL: [8, 0, 13], SQLite: [3, 33], TiDB: [8, 5], "SQL Server": [13] } as const;
// How a version is said when its number is not how people know it.
const SAID: Partial<Record<keyof typeof LEAST, string>> = { "SQL Server": "2016 (13.0)" };

// Which program the database's own words name, its version, and whether Pinpoint was tested on it.
export function identify(family: Accent["family"], words: string): Identity {
  const text = words.trim();
  const found = (name: string, version: string | undefined, group: DatabaseGroup): Identity => ({ name, version: version ?? "", group, tooOld: null });
  const known = (name: keyof typeof LEAST, version: string, group: DatabaseGroup): Identity => {
    const least = LEAST[name];
    if (!atLeast(version, least)) {
      if (group === "tested look-alike") return found(name, version, "not tested");
      return { name, version, group, tooOld: `the version: ${name} ${SAID[name] ?? least.join(".")} or later is needed, and this is ${version}.` };
    }
    return found(name, version, group);
  };
  if (family === "postgres") {
    const cockroach = /CockroachDB\b.*?v?(\d+(?:\.\d+)*)/.exec(text);
    if (cockroach) return found("CockroachDB", cockroach[1], "not tested");
    const yugabyte = /PostgreSQL [\d.]+-YB-(\d+(?:\.\d+)*)/.exec(text);
    if (yugabyte) return found("YugabyteDB", yugabyte[1], "not tested");
    const postgres = /^PostgreSQL (\d+(?:\.\d+)*)/.exec(text);
    if (postgres && !/Redshift/.test(text)) return known("PostgreSQL", postgres[1]!, "tested");
    return found(text.split(/\s/)[0] || "A database speaking PostgreSQL's language", undefined, "not tested");
  }
  if (family === "mysql") {
    const tidb = /TiDB-v(\d+(?:\.\d+)*)/.exec(text);
    if (tidb) return known("TiDB", tidb[1]!, "tested look-alike");
    const mariadb = /(\d+(?:\.\d+)*)-MariaDB/.exec(text);
    if (mariadb) return found("MariaDB", mariadb[1], "not tested");
    if (/Vitess/i.test(text)) return found("Vitess", /^(\d+(?:\.\d+)*)/.exec(text)?.[1], "not tested");
    const aurora = /mysql_aurora\.(\d+(?:\.\d+)*)/.exec(text);
    if (aurora) return found("Aurora MySQL", aurora[1], "not tested");
    const mysql = /^(\d+\.\d+\.\d+)(?:$|[-+])/.exec(text);
    if (mysql) return known("MySQL", mysql[1]!, "tested");
    return found("A database speaking MySQL's language", text, "not tested");
  }
  if (family === "mssql") {
    const version = /\s-\s(\d+(?:\.\d+)+)/.exec(text)?.[1];
    // Azure SQL (Database and Managed Instance) is SQL Server's engine run by Microsoft, always
    // the newest, and names itself so; it has had no round of its own (D-131).
    if (/^Microsoft SQL Azure\b/.test(text)) return found("Azure SQL", version, "not tested");
    if (/Babelfish/i.test(text)) return found("Babelfish", /\(Babelfish (\d+(?:\.\d+)*)\)/i.exec(text)?.[1] ?? version, "not tested");
    if (/^Microsoft SQL Server\b/.test(text) && version) return known("SQL Server", version, "tested");
    return found(text.split(/\s-\s/)[0] || "A database speaking SQL Server's language", version, "not tested");
  }
  const sqlite = /^(\d+(?:\.\d+)*)$/.exec(text);
  return sqlite ? known("SQLite", sqlite[1]!, "tested") : found("SQLite", text, "not tested");
}

function atLeast(version: string, least: readonly number[]): boolean {
  const parts = version.split(".").map(Number);
  for (let i = 0; i < least.length; i++) {
    const part = parts[i] ?? 0;
    if (part !== least[i]) return part > least[i]!;
  }
  return true;
}

// Which database this is, asked of the database itself. Run before the migrations.
export async function identifyDatabase(db: Db, accent: Accent): Promise<Identity> {
  const { rows } = await sql<{ words: string }>`select ${accent.version()} as words`.execute(db);
  return identify(accent.family, String(rows[0]?.words ?? ""));
}

// The whole check, after the migrations: which database, then each thing the store relies on, one
// after another. Each try leaves nothing behind. When cancelling does not work, the rest are not
// tried, since each would leave what it wrote.
export async function checkDatabase(db: Db, accent: Accent): Promise<DatabaseCheck> {
  const { tooOld, ...who } = await identifyDatabase(db, accent);
  if (tooOld) return { ...who, missing: [tooOld] };
  const cancels = await transactionsCancel(db);
  if (cancels) return { ...who, missing: [cancels] };
  const missing: string[] = [];
  for (const tried of [
    () => foreignKeysHold(db, accent),
    () => jsonWorks(db, accent),
    () => (accent.rowLocks ? rowLocksHold(db) : Promise.resolve(null)),
    () => (accent.rowLocks ? readsDoNotWait(db, accent) : Promise.resolve(null)),
    () => oneTaskLockHolds(db, accent),
  ]) {
    const gap = await tried();
    if (gap) missing.push(gap);
  }
  return { ...who, missing };
}

// The line the server says at start.
export function startLine(check: DatabaseCheck): string {
  const named = `${check.name}${check.version ? ` ${check.version}` : ""}`;
  if (check.group === "tested") return `Database: ${named}, tested with Pinpoint.`;
  if (check.group === "tested look-alike") return `Database: ${named}, a look-alike tested with Pinpoint.`;
  return `Database: ${named}, not tested with Pinpoint; checked at start, it does everything Pinpoint relies on.`;
}

// What the server says instead of starting, or null when nothing is missing.
export function refusal(check: DatabaseCheck): string | null {
  if (check.missing.length === 0) return null;
  const named = `${check.name}${check.version ? ` ${check.version}` : ""}`;
  return [
    `Pinpoint cannot start on ${named}: it does not do what Pinpoint relies on to keep comments safe.`,
    ...check.missing.map((gap) => `  - ${gap}`),
    ...(check.group === "not tested" ? [`${check.name} is not a database Pinpoint has been tested on, so it was checked at start.`] : []),
    `Pinpoint is tested on PostgreSQL 13 and later, SQLite 3.33 and later, MySQL 8.0.13 and later, SQL Server 2016 (13.0) and later, MongoDB 4.2 and later (on a replica set), and TiDB v8.5 and later (which speaks MySQL's language).`,
  ].join("\n");
}

// ---------- The tries ----------

// Thrown at the end of a try to cancel its transaction.
class Cancelled extends Error {}

// Runs `work` in a transaction that is then cancelled, and gives back what `work` gave.
async function cancelled<T>(db: Db, work: (tx: Transaction<Database>) => Promise<T>): Promise<T> {
  let result!: T;
  try {
    await db.transaction().execute(async (tx) => {
      result = await work(tx);
      throw new Cancelled();
    });
  } catch (error) {
    if (!(error instanceof Cancelled)) throw error;
  }
  return result;
}

const probeKey = () => `pinpoint-start-check-${randomUUID()}`;
const PROBE_NAME = "Pinpoint start check";
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

// A cancelled change leaves nothing. Without this, none of the rest can be tried safely.
export async function transactionsCancel(db: Db): Promise<string | null> {
  const key = probeKey();
  try {
    await cancelled(db, (tx) => tx.insertInto("project").values({ id: randomUUID(), key, name: PROBE_NAME }).execute());
    const kept = await db.selectFrom("project").select("id").where("key", "=", key).executeTakeFirst();
    if (!kept) return null;
    await db.deleteFrom("project").where("key", "=", key).execute();
    return "transactions: a change that was cancelled was kept.";
  } catch (error) {
    return `transactions: they could not be tried (${message(error)}).`;
  }
}

// A row pointing at one that is not there is refused: a thread line for a comment that does not exist.
export async function foreignKeysHold(db: Db, accent: Accent): Promise<string | null> {
  try {
    await cancelled(db, (tx) => tx.insertInto("event").values({ id: randomUUID(), comment_id: randomUUID(), type: "reply", seq: 1 }).execute());
  } catch (error) {
    if (accent.brokenForeignKey(error)) return null;
    return `foreign keys: they could not be tried (${message(error)}).`;
  }
  return "foreign keys: a thread line for a comment that does not exist was kept.";
}

const place = (file: string) => ({ id: `${file}:1:1`, file, line: 1, col: 1, tag: "div", component: null, shared: false });

// Reading inside JSON documents and lists, as the store does: a comment's code places (by file and
// by folder, with _ read as itself, letter case kept), a role's permissions, the start of a page's address.
export async function jsonWorks(db: Db, accent: Accent): Promise<string | null> {
  try {
    const found = await cancelled(db, async (tx) => {
      const project = { id: randomUUID(), key: probeKey(), name: PROBE_NAME };
      const person = { id: randomUUID(), email: `${project.key}@pinpoint.invalid`, name: PROBE_NAME };
      const environment = { id: randomUUID(), project_id: project.id, name: "production" as const };
      await tx.insertInto("project").values(project).execute();
      await tx.insertInto("person").values(person).execute();
      await tx.insertInto("environment").values(environment).execute();
      await tx.insertInto("role").values({ id: randomUUID(), project_id: project.id, key: null, name: PROBE_NAME, permissions: ["view", "edit"] }).execute();
      const codeLocation = { source: "manifest", drawn_at: place("src/ui/box.tsx"), used_at: [], leading: place("src/totals/card.tsx"), fiber_found: false };
      await tx
        .insertInto("comment")
        .values({
          id: randomUUID(),
          project_id: project.id,
          number: 1,
          client_id: randomUUID(),
          environment_id: environment.id,
          commit: null,
          changed: false,
          author_id: person.id,
          author_key_id: null,
          kind: "note",
          title: null,
          text: PROBE_NAME,
          page_url: "http://localhost/totals?month=5",
          page_path: "/totals?month=5",
          page_title: PROBE_NAME,
          viewport: accent.json({ width: 1, height: 1, scale: 1 }) as never,
          browser: PROBE_NAME,
          app_context: accent.json({}) as never,
          anchor: accent.json({}) as never,
          plain_name: PROBE_NAME,
          tag: "div",
          code_location: accent.json(codeLocation) as never,
          requests: accent.json([]) as never,
          errors: accent.json([]) as never,
          steps: accent.json([]) as never,
        })
        .execute();
      // A yes or no is selected as 1 or 0: SQL Server selects no yes or no itself.
      const yesNo = (said: RawBuilder<SqlBool>) => sql<number>`case when ${said} then 1 else 0 end`;
      return tx
        .selectFrom("comment")
        .innerJoin("role", "role.project_id", "comment.project_id")
        .select([
          accent.jsonText("comment.code_location", "leading", "file").as("leading"),
          accent.jsonText("comment.code_location", "source").as("source"),
          yesNo(accent.placeIn("comment.code_location", "src/totals")).as("in_folder"),
          yesNo(accent.placeIn("comment.code_location", "src/tot")).as("in_part_of_a_name"),
          yesNo(accent.placeIn("comment.code_location", "src_totals")).as("underscore_as_anything"),
          yesNo(accent.placeIn("comment.code_location", "src/ui/box.tsx")).as("drawn_file"),
          yesNo(accent.placeIn("comment.code_location", "SRC/totals")).as("in_other_case"),
          yesNo(accent.listHas("role.permissions", "view")).as("has_view"),
          yesNo(accent.listHas("role.permissions", "delete")).as("has_delete"),
          accent.listLength("role.permissions").as("permissions"),
          yesNo(accent.startsWith("comment.page_path", "/totals?")).as("page_starts"),
        ])
        .where("comment.project_id", "=", project.id)
        .executeTakeFirstOrThrow();
    });
    const yes = (value: unknown) => value === true || Number(value) === 1;
    const got = {
      leading: found.leading,
      source: found.source,
      in_folder: yes(found.in_folder),
      in_part_of_a_name: yes(found.in_part_of_a_name),
      underscore_as_anything: yes(found.underscore_as_anything),
      drawn_file: yes(found.drawn_file),
      in_other_case: yes(found.in_other_case),
      has_view: yes(found.has_view),
      has_delete: yes(found.has_delete),
      permissions: Number(found.permissions),
      page_starts: yes(found.page_starts),
    };
    const wanted = { leading: "src/totals/card.tsx", source: "manifest", in_folder: true, in_part_of_a_name: false, underscore_as_anything: false, drawn_file: true, in_other_case: false, has_view: true, has_delete: false, permissions: 2, page_starts: true };
    const wrong = Object.keys(wanted).filter((k) => got[k as keyof typeof got] !== wanted[k as keyof typeof wanted]);
    return wrong.length === 0 ? null : `JSON functions: reading inside a document or a list gave the wrong answer for ${wrong.join(", ")}.`;
  } catch (error) {
    return `JSON functions: they could not be used (${message(error)}).`;
  }
}

// A row locked by one change is refused to a second that will not wait ("for update nowait"), and
// taken at once when the first lets go: so the refusal was the lock, not the words.
export async function rowLocksHold(db: Db): Promise<string | null> {
  const id = randomUUID();
  const lock = (tx: Transaction<Database>) => tx.selectFrom("project").select("id").where("id", "=", id).forUpdate().noWait().execute();
  try {
    await db.insertInto("project").values({ id, key: probeKey(), name: PROBE_NAME }).execute();
    let letGo!: () => void;
    const until = new Promise<void>((done) => (letGo = done));
    let holding!: () => void;
    const held = new Promise<void>((done) => (holding = done));
    const holder = cancelled(db, async (tx) => {
      await lock(tx);
      holding();
      await until;
    });
    await Promise.race([held, holder]);
    let second: string | null = null;
    try {
      await cancelled(db, lock);
      second = "row locks: a second change to a row went ahead while the first held it.";
    } catch {
      // Refused while it was held, as it must be.
    }
    letGo();
    await holder;
    if (second) return second;
    await cancelled(db, lock);
    return null;
  } catch (error) {
    return `row locks: they could not be tried (${message(error)}).`;
  } finally {
    await db.deleteFrom("project").where("id", "=", id).execute().catch(() => {});
  }
}

// A read is not kept waiting by a change still going on to the same row: it sees the row as it was
// saved, as on Postgres. Where reads wait, two changes reading each other's rows can end up waiting
// for each other, and one is stopped. The read is given two seconds.
export async function readsDoNotWait(db: Db, accent: Accent): Promise<string | null> {
  const id = randomUUID();
  try {
    await db.insertInto("project").values({ id, key: probeKey(), name: PROBE_NAME }).execute();
    let letGo!: () => void;
    const until = new Promise<void>((done) => (letGo = done));
    let holding!: () => void;
    const held = new Promise<void>((done) => (holding = done));
    const holder = cancelled(db, async (tx) => {
      await tx.updateTable("project").set({ name: `${PROBE_NAME}, changing` }).where("id", "=", id).execute();
      holding();
      await until;
    });
    await Promise.race([held, holder]);
    const read = db.selectFrom("project").select("name").where("id", "=", id).executeTakeFirst();
    const answer = await Promise.race([read.then((row) => row?.name ?? null), new Promise<"waited">((done) => setTimeout(() => done("waited"), 2000))]);
    letGo();
    await holder;
    await read;
    if (answer === PROBE_NAME) return null;
    if (answer !== "waited") return "reading: a read saw a change that was not saved.";
    const turnOn = accent.family === "mssql" ? ` Turn on READ_COMMITTED_SNAPSHOT: "alter database [name] set read_committed_snapshot on".` : "";
    return `reading: a read waited for a change still going on to the same row.${turnOn}`;
  } catch (error) {
    return `reading: it could not be tried (${message(error)}).`;
  } finally {
    await db.deleteFrom("project").where("id", "=", id).execute().catch(() => {});
  }
}

// Two first setups never run at once (the first Owner, design.md 11.6): a second waits until the
// first has ended. The first holds for half a second, which a second without the lock would use to
// come in.
export async function oneTaskLockHolds(db: Db, accent: Accent): Promise<string | null> {
  const alone = (work: () => Promise<void>) =>
    accent
      .firstSetupAlone(db, async () => {
        await work();
        throw new Cancelled();
      })
      .catch((error: unknown) => {
        if (!(error instanceof Cancelled)) throw error;
      });
  try {
    // Two connections open first, so the second setup is not slowed by opening one: a second that
    // came late only because of that would look as if it had waited its turn.
    await Promise.all([1, 2].map(() => sql`select 1 as one`.execute(db)));
    let letGo!: () => void;
    const until = new Promise<void>((done) => (letGo = done));
    let holding!: () => void;
    const held = new Promise<void>((done) => (holding = done));
    let firstEnded = 0;
    let secondCame = 0;
    const first = alone(async () => {
      holding();
      await until;
      firstEnded = performance.now();
    });
    await Promise.race([held, first]);
    const second = alone(async () => {
      secondCame = performance.now();
    });
    await new Promise((done) => setTimeout(done, 500));
    letGo();
    await Promise.all([first, second]);
    return secondCame >= firstEnded ? null : "the one-task lock: two first setups ran at the same time.";
  } catch (error) {
    return `the one-task lock: it could not be tried (${message(error)}).`;
  }
}
