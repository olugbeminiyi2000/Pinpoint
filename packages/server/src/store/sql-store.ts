// The store on SQL databases, through Kysely (design.md 9.2, 10, D-076, D-125). One store for the
// SQL family: Kysely writes each query in the accent of the database it is connected to, and the
// few things the databases really do differently come from the store's `Accent` (sql-accent.ts).
// Postgres (M3 step 11, part 1), SQLite (part 2, D-126) and MySQL (part 3, D-128); SQL Server
// follows, each checked by the same store suite (D-124).
//
// Written so every database can run it (D-128): no write hands its row back ("returning", which
// MySQL lacks). A new row's id is made here (randomUUID), and a row is read after it is written,
// inside the same transaction; "add unless it is there" and "add or change" go through
// unlessThere and orUpdate, which say it in the database's own words.
import { randomUUID } from "node:crypto";
import { KEYS_PER_PERSON, PERMISSIONS, appearanceOut, pageGroupOf, type Appearance, type Change, type CodeLocation, type Comment, type CommentFacets, type CommentSummary, type DeployedEnvironment, type EnvironmentName, type Extra, type PageName, type PageOf, type Permission, type Picture, type Pin, type Pins, type Piece, type ProjectCard, type ProjectLimits, type ThreadEvent, type WaitingForFix } from "@pinpointjs/shared";
import { sql, type Expression, type ExpressionBuilder, type Insertable, type Kysely, type SqlBool, type UpdateResult } from "kysely";
import { DEFAULT_ROLES } from "../access/permissions";
import { formatNumber, parseNumber } from "../comment/comment-number";
import { takenFrom, type CommitPlan, type CommitState, type Move } from "../comment/status-rules";
import { connect, type Db } from "../db/connect";
import type { ChangeRecordTable, Database, EventTable, ExtraTable, PictureRow, ProjectRow } from "../db/tables";
import { passTargetsOf } from "./pass-targets";
import { postgresAccent, type Accent } from "./sql-accent";
import { commentWords, filesOf, laterWords, type WeightedWord } from "../search/search-index";
import { checkDatabase } from "./start-check";
import {
  BadCursor,
  type AcceptInvite,
  type AcceptResult,
  type AccountRecord,
  type Actor,
  type BuildList,
  type ChangePage,
  type CommentFilter,
  type CommentRef,
  type CreateComment,
  type CreateCommentResult,
  type DatabaseCheck,
  type EnvironmentStanding,
  type ExtraFile,
  type ExtraRefused,
  type FacetName,
  FOR_ME_OPEN,
  FOR_ME_TO_CHECK,
  type NewExtraImage,
  type SearchedWord,
  fromRankedCursor,
  rankedCursorFor,
  type FirstOwnerResult,
  type GiveRole,
  type GiveRoleResult,
  type InviteFacts,
  type InviteRecord,
  type KeyAuth,
  type KeyRecord,
  type MemberAccess,
  type MemberRecord,
  type MoveRefused,
  type PassRefused,
  type PassTarget,
  type NamedCommit,
  type NewDeploy,
  type NewInvite,
  type NewKey,
  type NewKeyResult,
  type NewOwner,
  type NewPicture,
  type NewProject,
  type NewTeamProject,
  type NewWidgetToken,
  type PersonRecord,
  type PictureRecord,
  type PieceFile,
  type ProjectRecord,
  type RoleChange,
  type RoleRecord,
  type RoleWithCount,
  type SettingsChange,
  type Store,
  type Viewer,
  type WaitingComment,
  type WidgetAuth,
} from "./store";

type Tx = Kysely<Database>;
type NewChange = Omit<Insertable<ChangeRecordTable>, "seq" | "created_at">;

const accountColumns = ["person.id", "person.email", "person.name", "person.owner", "person.password_hash", "person.disabled_at"] as const;
type AccountRow = { id: string; email: string; name: string; owner: boolean; password_hash: string | null; disabled_at: Date | null };

function accountOut(row: AccountRow): AccountRecord {
  return { id: row.id, email: row.email, name: row.name, owner: row.owner, passwordHash: row.password_hash, disabled: row.disabled_at !== null };
}

const keyColumns = [
  "access_key.id",
  "access_key.name",
  "access_key.hint",
  "access_key.role_name as role",
  "person.id as person_id",
  "person.name as person_name",
  "person.email as person_email",
  "access_key.created_at as made_at",
  "access_key.last_used_at",
  "access_key.ends_at",
  "access_key.turned_off_at",
] as const;

type KeyRow = { id: string; name: string; hint: string; role: string; person_id: string; person_name: string; person_email: string; made_at: Date; last_used_at: Date | null; ends_at: Date | null; turned_off_at: Date | null };

function keyOut(row: KeyRow): KeyRecord {
  return {
    id: row.id,
    name: row.name,
    hint: row.hint,
    role: row.role,
    person: { id: row.person_id, name: row.person_name, email: row.person_email },
    madeAt: row.made_at,
    lastUsedAt: row.last_used_at,
    endsAt: row.ends_at,
    turnedOffAt: row.turned_off_at,
  };
}

function projectRecord(row: ProjectRow): ProjectRecord {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    comment_max_chars: row.comment_max_chars,
    shared_folders: row.shared_folders,
    allowedOrigins: row.allowed_origins,
    pageNames: row.page_names ?? [],
    limits: {
      comments_per_day: row.comments_per_day,
      comment_max_chars: row.comment_max_chars,
      space_limit_bytes: row.space_limit_bytes,
      fixed_pictures_keep_days: row.fixed_pictures_keep_days,
      passes_most: row.passes_most ?? null,
      extras_most: row.extras_most,
    },
  };
}

function pictureOut(row: PictureRow, projectKey: string): PictureRecord {
  return {
    projectKey,
    id: row.id,
    kind: row.kind,
    width: row.width,
    height: row.height,
    bytes: row.bytes,
    mixed: row.mixed,
    storageKey: row.storage_key,
    commentId: row.comment_id,
  };
}

// The record's cursor is the place of its last entry on the page; the next page holds earlier ones.
function changeCursorFor(seq: number): string {
  return `c${seq}`;
}
function fromChangeCursor(cursor: string | undefined): number | null {
  if (cursor === undefined) return null;
  const m = /^c([1-9][0-9]{0,15})$/.exec(cursor);
  if (!m) throw new BadCursor();
  return Number(m[1]);
}

// The cursor is the number of the last comment on the page; the next page holds smaller ones.
// Comments are never renumbered, so a page never skips or repeats one when new comments arrive.
function cursorFor(n: number): string {
  return `n${n}`;
}
function fromCursor(cursor: string | undefined): number | null {
  if (cursor === undefined) return null;
  const m = /^n([1-9][0-9]{0,9})$/.exec(cursor);
  if (!m) throw new BadCursor();
  return Number(m[1]);
}

const isId = (text: string) => /^[0-9a-f-]{36}$/i.test(text);

// Every table, as one helper writing to any of them sees it.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- one helper for every table
type AnyDb = Kysely<any>;

// Adds the rows, leaving out each whose unique value is there already; says whether any was added.
// `column` is any column of the table: MySQL's way is to set it to itself.
//
// SQL Server has no words for it. One row is tried, and a refusal by a unique rule means it was
// there. Many rows go in one query adding those whose `key` (the columns of the unique rule they may
// meet) is not there yet; only if a unique rule still refuses them, because another change added
// one of them at the same moment, is each tried on its own. (A refused statement leaves its
// transaction going there, db/mssql.ts.)
async function addUnlessThere<T extends keyof Database & string>(db: Db, accent: Accent, table: T, rows: Insertable<Database[T]>[], column: string, key: string[] = []): Promise<boolean> {
  const into = () => (db as AnyDb).insertInto(table as string);
  if (accent.clash !== "try") {
    const tried = await into()
      .values(rows)
      .$call((q) => (accent.clash === "on_duplicate_key" ? q.onDuplicateKeyUpdate({ [column]: sql.ref(column) }) : q.onConflict((oc) => oc.doNothing())))
      .executeTakeFirst();
    return Number(tried?.numInsertedOrUpdatedRows ?? 0) > 0;
  }
  try {
    if (rows.length === 1 || key.length === 0) {
      await into().values(rows).execute();
      return true;
    }
    return (await addWhereMissing(db, table, rows, key)) > 0;
  } catch (error) {
    if (accent.brokenUnique(error) === null) throw error;
    if (rows.length === 1) return false;
  }
  let any = false;
  for (const row of rows) {
    try {
      await into().values(row).execute();
      any = true;
    } catch (error) {
      if (accent.brokenUnique(error) === null) throw error;
    }
  }
  return any;
}

// "insert ... select ... where not exists": the rows whose `key` is not in the table yet, in one query.
async function addWhereMissing(db: Db, table: string, rows: Record<string, unknown>[], key: string[]): Promise<number> {
  const columns = Object.keys(rows[0]!);
  const list = sql.join(columns.map((c) => sql.id(c)));
  const values = sql.join(rows.map((row) => sql`(${sql.join(columns.map((c) => row[c]))})`));
  const same = sql.join(
    key.map((k) => sql`${sql.id(table, k)} = ${sql.id("v", k)}`),
    sql` and `,
  );
  const added = await sql`insert into ${sql.table(table)} (${list}) select ${list} from (values ${values}) as v (${list}) where not exists (select 1 from ${sql.table(table)} where ${same})`.execute(db);
  return Number(added.numAffectedRows ?? 0);
}

// Adds the row, or changes `set` in the one already there with the same `columns` (a unique rule).
// On SQL Server the row is tried, and changed when the rule refuses it.
async function addOrUpdate<T extends keyof Database & string>(db: Db, accent: Accent, table: T, row: Insertable<Database[T]>, columns: (keyof Database[T] & string)[], set: Record<string, unknown>): Promise<void> {
  const into = () => (db as AnyDb).insertInto(table as string).values(row);
  if (accent.clash === "on_duplicate_key") return void (await into().onDuplicateKeyUpdate(set).execute());
  if (accent.clash === "on_conflict") return void (await into().onConflict((oc) => oc.columns(columns).doUpdateSet(set)).execute());
  try {
    await into().execute();
  } catch (error) {
    if (accent.brokenUnique(error) === null) throw error;
    const same = row as Record<string, unknown>;
    await columns.reduce((q, c) => q.where(sql<SqlBool>`${sql.ref(c)} = ${same[c]}`), (db as AnyDb).updateTable(table as string).set(set)).execute();
  }
}

// How many rows of `columns` values go in one query, under the database's limit on values.
const rowsAtOnce = (accent: Accent, columns: number) => Math.min(1000, Math.floor(accent.mostValues / columns));
const changed = (result: UpdateResult) => Number(result.numUpdatedRows);
// Comments grouped again at a time when page names change (D-150).
const REGROUP_SLICE = 500;

// "IN" a list. An empty list matches nothing (SQL has no "IN ()").
function inList(column: string, values: readonly string[]): Expression<SqlBool> {
  return values.length === 0 ? sql<SqlBool>`1 = 0` : sql<SqlBool>`${sql.ref(column)} in (${sql.join(values)})`;
}

export class SqlStore implements Store {
  constructor(
    private readonly db: Db,
    private readonly accent: Accent = postgresAccent,
    private readonly closeConnection: () => Promise<void> = async () => {},
  ) {}

  static open(url: string): SqlStore {
    const { db, close } = connect(url);
    return new SqlStore(db, postgresAccent, close);
  }

  checkDatabase(): Promise<DatabaseCheck> {
    return checkDatabase(this.db, this.accent);
  }

  // The name a person's work is shown under: theirs, or "Ada's agent" when it was done through one
  // of their keys (design.md 11.6, step 4). Null when there is no person.
  private shownName(name: string, keyId: string) {
    return sql<string>`case when ${sql.ref(keyId)} is null then ${sql.ref(name)} else ${this.accent.agentName(sql.ref(name))} end`;
  }

  // A key that works now: not turned off, and not past its end date.
  private keyWorks() {
    return sql<SqlBool>`(access_key.turned_off_at is null and (access_key.ends_at is null or access_key.ends_at > ${this.accent.now()}))`;
  }

  async saveProject(input: NewProject): Promise<ProjectRecord> {
    const values = {
      key: input.key,
      name: input.name,
      allowed_origins: input.allowedOrigins,
      shared_folders: input.sharedFolders,
      page_names: this.accent.json([]), // written, not left to a default: see migrations/mysql/0002
      ...(input.commentMaxChars ? { comment_max_chars: input.commentMaxChars } : {}),
    };
    return this.db.transaction().execute(async (tx) => {
      await addOrUpdate(tx, this.accent, "project", { id: randomUUID(), ...values }, ["key"], { name: values.name, allowed_origins: values.allowed_origins, shared_folders: values.shared_folders });
      const row = await tx.selectFrom("project").selectAll().where("key", "=", values.key).executeTakeFirstOrThrow();
      // A project with no roles gets the default ones: a new project, or one made before roles.
      // Two saves at once both add them; the second's are already there and are skipped.
      const some = await tx.selectFrom("role").select("id").where("project_id", "=", row.id).limit(1).executeTakeFirst();
      if (!some) await addDefaultRoles(tx, this.accent, row.id);
      return projectRecord(row);
    });
  }

  async findProject(key: string): Promise<ProjectRecord | null> {
    const row = await this.db.selectFrom("project").selectAll().where("key", "=", key).executeTakeFirst();
    return row ? projectRecord(row) : null;
  }

  async allowedOrigins(): Promise<string[]> {
    const rows = await this.db.selectFrom("project").select("allowed_origins").execute();
    return [...new Set(rows.flatMap((row) => row.allowed_origins))];
  }

  async savePerson(email: string, name: string): Promise<PersonRecord> {
    return this.db.transaction().execute(async (tx) => {
      await addOrUpdate(tx, this.accent, "person", { id: randomUUID(), email, name }, ["email"], { name });
      return tx.selectFrom("person").select(["id", "email", "name"]).where("email", "=", email).executeTakeFirstOrThrow();
    });
  }

  async findAccount(email: string): Promise<AccountRecord | null> {
    const row = await this.db.selectFrom("person").select(accountColumns).where("email", "=", email).executeTakeFirst();
    return row ? accountOut(row) : null;
  }

  async appearanceOf(personId: string): Promise<Appearance> {
    const row = await this.db.selectFrom("person").select(["theme", "accent", "tint"]).where("id", "=", personId).executeTakeFirst();
    return appearanceOut(row);
  }

  async saveAppearance(personId: string, appearance: Appearance): Promise<void> {
    await this.db
      .updateTable("person")
      .set({ theme: appearance.theme === "computer" ? null : appearance.theme, accent: appearance.accent, tint: appearance.tint === true })
      .where("id", "=", personId)
      .execute();
  }

  async hasOwner(): Promise<boolean> {
    const row = await this.db.selectFrom("person").select("id").where("owner", "=", true).limit(1).executeTakeFirst();
    return row !== undefined;
  }

  async createFirstOwner({ email, name, passwordHash }: NewOwner): Promise<FirstOwnerResult> {
    // One setup at a time: a second waits, then sees the first one's Owner.
    return this.accent.firstSetupAlone(this.db, async (tx) => {
      const owner = await tx.selectFrom("person").select("id").where("owner", "=", true).limit(1).executeTakeFirst();
      if (owner) return { refused: "owner_exists" as const };
      const existing = await tx.selectFrom("person").select(["id", "password_hash"]).where("email", "=", email).executeTakeFirst();
      // Local mode's people (no password) may become the Owner; someone who can sign in already is
      // not taken over.
      if (existing?.password_hash) return { refused: "email_taken" as const };
      const id = existing?.id ?? randomUUID();
      if (existing) await tx.updateTable("person").set({ name, password_hash: passwordHash, owner: true }).where("id", "=", id).execute();
      else await tx.insertInto("person").values({ id, email, name, password_hash: passwordHash, owner: true }).execute();
      const row = await tx.selectFrom("person").select(accountColumns).where("id", "=", id).executeTakeFirstOrThrow();
      await record(tx, { what: "first_owner", by_person_id: row.id, about_person_id: row.id });
      return { person: accountOut(row) };
    });
  }

  async makeOwner(email: string, by: string | null): Promise<boolean> {
    return this.db.transaction().execute(async (tx) => {
      const made = await tx.selectFrom("person").select("id").where("email", "=", email).executeTakeFirst();
      if (!made) return false;
      await tx.updateTable("person").set({ owner: true }).where("id", "=", made.id).execute();
      await record(tx, { what: "made_owner", by_person_id: by, about_person_id: made.id });
      return true;
    });
  }

  async createSession(personId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    await this.db.insertInto("session").values({ person_id: personId, token_hash: tokenHash, expires_at: expiresAt }).execute();
  }

  async findSession(tokenHash: string): Promise<AccountRecord | null> {
    const row = await this.db
      .selectFrom("session")
      .innerJoin("person", "person.id", "session.person_id")
      .select(accountColumns)
      .where("session.token_hash", "=", tokenHash)
      .where("session.expires_at", ">", this.accent.now())
      .where("person.disabled_at", "is", null)
      .executeTakeFirst();
    return row ? accountOut(row) : null;
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.db.deleteFrom("session").where("token_hash", "=", tokenHash).execute();
  }

  async createPasswordReset(personId: string, tokenHash: string, expiresAt: Date, by: string | null): Promise<void> {
    await this.db.transaction().execute(async (tx) => {
      await tx.insertInto("password_reset").values({ person_id: personId, token_hash: tokenHash, expires_at: expiresAt }).execute();
      await record(tx, { what: "password_link", by_person_id: by, about_person_id: personId });
    });
  }

  async findPasswordReset(tokenHash: string): Promise<AccountRecord | null> {
    const row = await this.db
      .selectFrom("password_reset")
      .innerJoin("person", "person.id", "password_reset.person_id")
      .select(accountColumns)
      .where("password_reset.token_hash", "=", tokenHash)
      .where("password_reset.used_at", "is", null)
      .where("password_reset.expires_at", ">", this.accent.now())
      .where("person.disabled_at", "is", null)
      .executeTakeFirst();
    return row ? accountOut(row) : null;
  }

  async usePasswordReset(tokenHash: string, passwordHash: string): Promise<boolean> {
    return this.db
      .transaction()
      .execute(async (tx) => {
        // Used up in the same statement that checks it, so a link used twice at once works once.
        const used = await tx
          .updateTable("password_reset")
          .set({ used_at: this.accent.now() })
          .where("token_hash", "=", tokenHash)
          .where("used_at", "is", null)
          .where("expires_at", ">", this.accent.now())
          .executeTakeFirstOrThrow();
        if (changed(used) === 0) return false;
        const reset = await tx.selectFrom("password_reset").select("person_id").where("token_hash", "=", tokenHash).executeTakeFirstOrThrow();
        const who = await tx
          .selectFrom("person")
          .select("id")
          .where("id", "=", reset.person_id)
          .where("disabled_at", "is", null)
          .$if(this.accent.rowLocks, (qb) => qb.forUpdate())
          .executeTakeFirst();
        if (!who) throw new ResetRefused();
        await tx.updateTable("person").set({ password_hash: passwordHash }).where("id", "=", who.id).execute();
        await tx.deleteFrom("session").where("person_id", "=", reset.person_id).execute();
        // A new password signs them out everywhere, the widget on every app included (11.2).
        await tx.updateTable("widget_token").set({ ended_at: this.accent.now() }).where("person_id", "=", reset.person_id).where("ended_at", "is", null).execute();
        return true;
      })
      .catch((error: unknown) => {
        if (error instanceof ResetRefused) return false;
        throw error;
      });
  }

  async projectCards(viewer: Viewer): Promise<ProjectCard[]> {
    const counted = (statuses: string[]) => sql<number>`sum(case when ${inList("comment.status", statuses)} then 1 else 0 end)`;
    const rows = await this.db
      .selectFrom("project")
      // The viewer's own role on each project: one at most, so it adds no rows.
      .leftJoin("membership", (join) => join.onRef("membership.project_id", "=", "project.id").on("membership.person_id", "=", viewer.personId))
      .leftJoin("role", "role.id", "membership.role_id")
      .leftJoin("comment", "comment.project_id", "project.id")
      .select((eb) => [
        "project.key",
        "project.name",
        eb.fn.count<number>("comment.id").as("comments"),
        counted(["open", "reopened"]).as("waiting"),
        counted(["in_progress"]).as("in_progress"),
        counted(["fixed", "live"]).as("fixed"),
        counted(["accepted", "answered", "wont_do"]).as("done"),
        eb.fn.max("comment.created_at").as("last_comment_at"),
        "role.name as role",
        "role.permissions",
        "project.allowed_origins",
      ])
      .$if(!viewer.owner, (qb) => qb.where(this.accent.listHas("role.permissions", "view")))
      // Every column shown is named, not only the ids: SQL Server asks it (D-131).
      .groupBy(["project.id", "project.key", "project.name", "project.allowed_origins", "role.id", "role.name", "role.permissions"])
      .orderBy("project.name", "asc")
      .execute();
    // What waits on the viewer in each (D-175): its own read, as SQL Server sums no subquery.
    const forMe = new Map(
      (
        await this.db
          .selectFrom("comment")
          .where(this.forMe(viewer.personId))
          .innerJoin("project", "project.id", "comment.project_id")
          .select((eb) => ["project.key", eb.fn.countAll<number>().as("count")])
          .groupBy("project.key")
          .execute()
      ).map((r) => [r.key, Number(r.count)]),
    );
    return rows.map((row) => ({
      key: row.key,
      name: row.name,
      comments: Number(row.comments),
      for_me: forMe.get(row.key) ?? 0,
      waiting: Number(row.waiting),
      in_progress: Number(row.in_progress),
      fixed: Number(row.fixed),
      done: Number(row.done),
      last_comment_at: row.last_comment_at === null ? null : new Date(row.last_comment_at).toISOString(),
      role: viewer.owner ? "Owner" : row.role!,
      permissions: viewer.owner ? [...PERMISSIONS] : (row.permissions as Permission[]),
      app_address: row.allowed_origins[0] ?? "",
    }));
  }

  async memberAccess(personId: string, projectKey: string): Promise<MemberAccess | null> {
    const row = await this.db
      .selectFrom("membership")
      .innerJoin("project", "project.id", "membership.project_id")
      .innerJoin("role", "role.id", "membership.role_id")
      .select(["role.name as role", "role.permissions"])
      .where("membership.person_id", "=", personId)
      .where("project.key", "=", projectKey)
      .executeTakeFirst();
    return row ? { role: row.role, permissions: row.permissions as Permission[] } : null;
  }

  async giveRole({ projectKey, personId, roleName, by }: GiveRole): Promise<GiveRoleResult> {
    return this.db.transaction().execute(async (tx) => {
      const found = await tx.selectFrom("project").select("id").where("key", "=", projectKey).executeTakeFirst();
      if (!found) return "no_project" as const;
      const given = await tx.selectFrom("role").select(["id", "name"]).where("project_id", "=", found.id).where("name", "=", roleName).executeTakeFirst();
      if (!given) return "no_role" as const;
      const made = await addUnlessThere(tx, this.accent, "membership", [{ id: randomUUID(), project_id: found.id, person_id: personId, role_id: given.id }], "id");
      if (made) {
        await record(tx, { what: "role_given", project_id: found.id, by_person_id: by, about_person_id: personId, role: given.name });
        return "given" as const;
      }
      // They are on the project already: their row stays locked until this ends, so two changes at
      // once are made one after the other and both recorded.
      const had = await tx
        .selectFrom("membership")
        .innerJoin("role", "role.id", "membership.role_id")
        .select(["membership.id", "membership.role_id", "role.name as role_name"])
        .where("membership.project_id", "=", found.id)
        .where("membership.person_id", "=", personId)
        .$if(this.accent.rowLocks, (qb) => qb.forUpdate("membership"))
        .executeTakeFirstOrThrow();
      if (had.role_id === given.id) return "same" as const;
      await tx.updateTable("membership").set({ role_id: given.id }).where("id", "=", had.id).execute();
      await record(tx, { what: "role_changed", project_id: found.id, by_person_id: by, about_person_id: personId, role: given.name, before: had.role_name });
      return "changed" as const;
    });
  }

  async removeMember(projectKey: string, personId: string, by: string | null): Promise<boolean> {
    return this.db.transaction().execute(async (tx) => {
      const found = await tx.selectFrom("project").select("id").where("key", "=", projectKey).executeTakeFirst();
      if (!found) return false;
      const gone = await tx
        .selectFrom("membership")
        .select(["id", "role_id"])
        .where("project_id", "=", found.id)
        .where("person_id", "=", personId)
        .$if(this.accent.rowLocks, (qb) => qb.forUpdate())
        .executeTakeFirst();
      if (!gone) return false;
      await tx.deleteFrom("membership").where("id", "=", gone.id).execute();
      // Their keys stop with them (11.6, limit 2), and stay off if they are invited back.
      await tx
        .updateTable("access_key")
        .set({ turned_off_at: this.accent.now(), turned_off_by: by })
        .where("project_id", "=", found.id)
        .where("person_id", "=", personId)
        .where("turned_off_at", "is", null)
        .execute();
      // So is the widget on the app's pages (11.2): they sign in again if they come back.
      await tx
        .updateTable("widget_token")
        .set({ ended_at: this.accent.now() })
        .where("project_id", "=", found.id)
        .where("person_id", "=", personId)
        .where("ended_at", "is", null)
        .execute();
      const had = await tx.selectFrom("role").select("name").where("id", "=", gone.role_id).executeTakeFirst();
      await record(tx, { what: "removed", project_id: found.id, by_person_id: by, about_person_id: personId, role: had?.name ?? null });
      return true;
    });
  }

  async listChanges(projectKey: string | null, page: { limit: number; next?: string | undefined }): Promise<ChangePage> {
    const before = fromChangeCursor(page.next);
    const rows = await this.db
      .selectFrom("change_record")
      .leftJoin("project", "project.id", "change_record.project_id")
      .leftJoin("person as by_person", "by_person.id", "change_record.by_person_id")
      .leftJoin("person as about_person", "about_person.id", "change_record.about_person_id")
      .selectAll("change_record")
      .select(["project.key as project_key", "by_person.name as by_name", "about_person.name as about_name", "about_person.email as about_email"])
      .$if(projectKey === null, (qb) => qb.where("change_record.project_id", "is", null))
      .$if(projectKey !== null, (qb) => qb.where("project.key", "=", projectKey!))
      .$if(before !== null, (qb) => qb.where("change_record.seq", "<", before!))
      .orderBy("change_record.seq", "desc")
      .limit(page.limit + 1)
      .execute();
    const items = rows.slice(0, page.limit).map(
      (row): Change => ({
        what: row.what,
        by: row.by_name === null ? null : { name: row.by_name },
        about: row.about_name === null || row.about_email === null ? null : { name: row.about_name, email: row.about_email },
        project: row.project_key,
        role: row.role,
        before: row.before,
        note: row.note,
        at: row.created_at.toISOString(),
      }),
    );
    const last = rows[page.limit - 1];
    return { items, next: rows.length > page.limit && last ? changeCursorFor(last.seq) : null };
  }

  async ownerCount(): Promise<number> {
    const row = await this.db
      .selectFrom("person")
      .select((eb) => eb.fn.countAll<number>().as("n"))
      .where("owner", "=", true)
      .where("disabled_at", "is", null)
      .executeTakeFirst();
    return Number(row?.n ?? 0);
  }

  async createProject(input: NewTeamProject): Promise<ProjectRecord | "key_taken"> {
    return this.db.transaction().execute(async (tx) => {
      const id = randomUUID();
      const made = await addUnlessThere(tx, this.accent, "project", [{ id, key: input.key, name: input.name, allowed_origins: input.allowedOrigins, shared_folders: input.sharedFolders, page_names: this.accent.json([]) }], "id");
      if (!made) return "key_taken" as const;
      const row = await tx.selectFrom("project").selectAll().where("id", "=", id).executeTakeFirstOrThrow();
      await addDefaultRoles(tx, this.accent, row.id);
      const admin = await tx.selectFrom("role").select(["id", "name"]).where("project_id", "=", row.id).where("key", "=", "admin").executeTakeFirstOrThrow();
      await tx.insertInto("membership").values({ project_id: row.id, person_id: input.by, role_id: admin.id }).execute();
      await record(tx, { what: "project_made", project_id: row.id, by_person_id: input.by });
      await record(tx, { what: "role_given", project_id: row.id, by_person_id: input.by, about_person_id: input.by, role: admin.name });
      return projectRecord(row);
    });
  }

  async projectRoles(projectKey: string): Promise<RoleWithCount[]> {
    const rows = await this.db
      .selectFrom("role")
      .innerJoin("project", "project.id", "role.project_id")
      .select([
        "role.id",
        "role.name",
        "role.key",
        "role.permissions",
        sql<number>`(select count(*) from membership where membership.role_id = role.id)`.as("people"),
        sql<number>`(select count(*) from access_key where access_key.role_id = role.id and ${this.keyWorks()})`.as("keys"),
      ])
      .where("project.key", "=", projectKey)
      .orderBy(this.accent.listLength("role.permissions"), "desc")
      .orderBy("role.name", "asc")
      .execute();
    return rows.map((r) => ({ ...r, permissions: r.permissions as Permission[], people: Number(r.people), keys: Number(r.keys) }));
  }

  async createRole(projectKey: string, change: RoleChange, by: string): Promise<RoleRecord | "name_taken" | "no_project"> {
    return this.db.transaction().execute(async (tx) => {
      const found = await tx.selectFrom("project").select("id").where("key", "=", projectKey).executeTakeFirst();
      if (!found) return "no_project" as const;
      const id = randomUUID();
      const tried = await addUnlessThere(tx, this.accent, "role", [{ id, project_id: found.id, name: change.name, permissions: change.permissions }], "id");
      if (!tried) return "name_taken" as const;
      const made = await tx.selectFrom("role").select(["id", "name", "key", "permissions"]).where("id", "=", id).executeTakeFirstOrThrow();
      await record(tx, { what: "role_made", project_id: found.id, by_person_id: by, role: made.name, note: change.permissions.join(", ") });
      return { ...made, permissions: made.permissions as Permission[] };
    });
  }

  async editRole(projectKey: string, roleId: string, change: RoleChange, by: string): Promise<"done" | "name_taken" | "not_found"> {
    if (!isId(roleId)) return "not_found";
    try {
      return await this.db.transaction().execute(async (tx) => {
        const was = await tx
          .selectFrom("role")
          .innerJoin("project", "project.id", "role.project_id")
          .select(["role.name", "role.project_id"])
          .where("role.id", "=", roleId)
          .where("project.key", "=", projectKey)
          .$if(this.accent.rowLocks, (qb) => qb.forUpdate("role"))
          .executeTakeFirst();
        if (!was) return "not_found" as const;
        await tx.updateTable("role").set({ name: change.name, permissions: change.permissions }).where("id", "=", roleId).execute();
        await record(tx, { what: "role_edited", project_id: was.project_id, by_person_id: by, role: change.name, before: was.name === change.name ? null : was.name, note: change.permissions.join(", ") });
        return "done" as const;
      });
    } catch (error) {
      if (this.accent.brokenUnique(error) === "role_project_name") return "name_taken";
      throw error;
    }
  }

  async deleteRole(projectKey: string, roleId: string, by: string): Promise<"done" | "in_use" | "not_found"> {
    if (!isId(roleId)) return "not_found";
    try {
      return await this.db.transaction().execute(async (tx) => {
        const was = await tx
          .selectFrom("role")
          .innerJoin("project", "project.id", "role.project_id")
          .select(["role.name", "role.project_id"])
          .where("role.id", "=", roleId)
          .where("project.key", "=", projectKey)
          .$if(this.accent.rowLocks, (qb) => qb.forUpdate("role"))
          .executeTakeFirst();
        if (!was) return "not_found" as const;
        // A working key keeps its role; a turned-off one keeps only the role's name. The role row is
        // locked, as making a key locks it, so a key made with it at this moment is counted here.
        const keys = await tx
          .selectFrom("access_key")
          .select((eb) => eb.fn.countAll<number>().as("n"))
          .where("access_key.role_id", "=", roleId)
          .where(this.keyWorks())
          .executeTakeFirstOrThrow();
        if (Number(keys.n) > 0) return "in_use" as const;
        // Turned-off keys let go of the role first, keeping its name (on SQL Server the database
        // does not do it by itself, migrations/mssql/0000_init.sql).
        await tx.updateTable("access_key").set({ role_id: null }).where("role_id", "=", roleId).execute();
        // The membership table refuses to lose a role in use (no action), so someone given the role
        // at this moment stops the delete rather than being left without one.
        await tx.deleteFrom("role").where("id", "=", roleId).execute();
        await record(tx, { what: "role_deleted", project_id: was.project_id, by_person_id: by, role: was.name });
        return "done" as const;
      });
    } catch (error) {
      if (this.accent.brokenForeignKey(error)) return "in_use";
      throw error;
    }
  }

  async updateSettings(projectKey: string, change: SettingsChange, by: string): Promise<boolean> {
    return this.db.transaction().execute(async (tx) => {
      const was = await tx.selectFrom("project").selectAll().where("key", "=", projectKey).$if(this.accent.rowLocks, (qb) => qb.forUpdate()).executeTakeFirst();
      if (!was) return false;
      const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
      const changed = [
        was.name === change.name ? null : "name",
        same(was.allowed_origins, change.allowedOrigins) ? null : "app addresses",
        same(was.shared_folders, change.sharedFolders) ? null : "shared folders",
        change.pageNames === undefined || JSON.stringify(was.page_names ?? []) === JSON.stringify(change.pageNames) ? null : "page names",
        ...limitsChanged(was, change.limits),
      ].filter((x): x is string => x !== null);
      if (changed.length === 0) return true;
      const limits = change.limits
        ? {
            comments_per_day: change.limits.comments_per_day,
            comment_max_chars: change.limits.comment_max_chars,
            space_limit_bytes: change.limits.space_limit_bytes,
            fixed_pictures_keep_days: change.limits.fixed_pictures_keep_days,
            passes_most: change.limits.passes_most,
            extras_most: change.limits.extras_most,
          }
        : {};
      await tx
        .updateTable("project")
        .set({ name: change.name, allowed_origins: change.allowedOrigins, shared_folders: change.sharedFolders, ...limits, ...(change.pageNames ? { page_names: this.accent.json(change.pageNames) } : {}) })
        .where("id", "=", was.id)
        .execute();
      await record(tx, { what: "settings_changed", project_id: was.id, by_person_id: by, note: changed.join(", ") });
      // New page names group the project's comments again, in this same change.
      if (changed.includes("page names")) await this.regroup(tx, was.id, change.pageNames!, false);
      return true;
    });
  }

  // Works out the page group of every comment of the project (or only those that have none yet),
  // a slice at a time, writing only the ones that change.
  private async regroup(tx: Db, projectId: string, names: PageName[], onlyMissing: boolean): Promise<void> {
    let after = 0;
    for (;;) {
      const rows = await tx
        .selectFrom("comment")
        .select(["id", "number", "page_path", "page_group"])
        .where("project_id", "=", projectId)
        .where("number", ">", after)
        .$if(onlyMissing, (qb) => qb.where("page_group", "=", ""))
        .orderBy("number")
        .limit(REGROUP_SLICE)
        .execute();
      for (const row of rows) {
        const group = pageGroupOf(row.page_path, names);
        if (group !== row.page_group) await tx.updateTable("comment").set({ page_group: group }).where("id", "=", row.id).execute();
      }
      if (rows.length < REGROUP_SLICE) return;
      after = rows[rows.length - 1]!.number;
    }
  }

  async fillPageGroups(): Promise<void> {
    const projects = await this.db.selectFrom("project").select(["id", "page_names"]).where((eb) => eb.exists(eb.selectFrom("comment").select("comment.id").whereRef("comment.project_id", "=", "project.id").where("comment.page_group", "=", ""))).execute();
    for (const project of projects) await this.db.transaction().execute((tx) => this.regroup(tx, project.id, project.page_names ?? [], true));
  }

  async deleteProject(projectKey: string, by: string): Promise<boolean> {
    return this.db.transaction().execute(async (tx) => {
      const gone = await tx.selectFrom("project").select(["id", "name", "key"]).where("key", "=", projectKey).$if(this.accent.rowLocks, (qb) => qb.forUpdate()).executeTakeFirst();
      if (!gone) return false;
      await tx.deleteFrom("project").where("id", "=", gone.id).execute();
      // Above projects: the project's own record goes with it.
      await record(tx, { what: "project_deleted", by_person_id: by, note: `${gone.name} (${gone.key})` });
      return true;
    });
  }

  async members(projectKey: string): Promise<MemberRecord[]> {
    return this.memberRows(projectKey, undefined);
  }

  async member(projectKey: string, personId: string): Promise<MemberRecord | null> {
    if (!isId(personId)) return null;
    const [found] = await this.memberRows(projectKey, personId);
    return found ?? null;
  }

  async pendingInvites(projectKey: string): Promise<InviteRecord[]> {
    const rows = await this.db
      .selectFrom("invite")
      .innerJoin("project", "project.id", "invite.project_id")
      .innerJoin("role", "role.id", "invite.role_id")
      .leftJoin("person", "person.id", "invite.made_by")
      .select(["invite.id", "role.name as role", "person.name as made_by", "invite.expires_at"])
      .where("project.key", "=", projectKey)
      .where("invite.used_at", "is", null)
      .where("invite.cancelled_at", "is", null)
      .where("invite.expires_at", ">", this.accent.now())
      .orderBy("invite.created_at", "desc")
      .execute();
    return rows.map((r) => ({ id: r.id, role: r.role, madeBy: r.made_by, expiresAt: r.expires_at }));
  }

  async createInvite({ projectKey, roleName, tokenHash, expiresAt, by }: NewInvite): Promise<boolean> {
    return this.db.transaction().execute(async (tx) => {
      const found = await tx
        .selectFrom("role")
        .innerJoin("project", "project.id", "role.project_id")
        .select(["project.id as project_id", "role.id as role_id", "role.name as role_name"])
        .where("project.key", "=", projectKey)
        .where("role.name", "=", roleName)
        .executeTakeFirst();
      if (!found) return false;
      await tx.insertInto("invite").values({ project_id: found.project_id, role_id: found.role_id, token_hash: tokenHash, expires_at: expiresAt, made_by: by }).execute();
      await record(tx, { what: "invited", project_id: found.project_id, by_person_id: by, role: found.role_name });
      return true;
    });
  }

  async cancelInvite(projectKey: string, inviteId: string, by: string): Promise<boolean> {
    if (!isId(inviteId)) return false;
    return this.db.transaction().execute(async (tx) => {
      const cancelled = await tx
        .updateTable("invite")
        .set({ cancelled_at: this.accent.now() })
        .where("id", "=", inviteId)
        .where("project_id", "=", (eb) => eb.selectFrom("project").select("id").where("key", "=", projectKey))
        .where("used_at", "is", null)
        .where("cancelled_at", "is", null)
        .where("expires_at", ">", this.accent.now())
        .executeTakeFirstOrThrow();
      if (changed(cancelled) === 0) return false;
      const invite = await tx.selectFrom("invite").select(["project_id", "role_id"]).where("id", "=", inviteId).executeTakeFirstOrThrow();
      const had = await tx.selectFrom("role").select("name").where("id", "=", invite.role_id).executeTakeFirst();
      await record(tx, { what: "invite_cancelled", project_id: invite.project_id, by_person_id: by, role: had?.name ?? null });
      return true;
    });
  }

  async findInvite(tokenHash: string): Promise<InviteFacts | null> {
    const row = await this.db
      .selectFrom("invite")
      .innerJoin("project", "project.id", "invite.project_id")
      .innerJoin("role", "role.id", "invite.role_id")
      .leftJoin("person", "person.id", "invite.made_by")
      .select(["project.key as project_key", "project.name as project_name", "role.name as role", "person.name as invited_by", "invite.expires_at"])
      .where("invite.token_hash", "=", tokenHash)
      .where("invite.used_at", "is", null)
      .where("invite.cancelled_at", "is", null)
      .where("invite.expires_at", ">", this.accent.now())
      .executeTakeFirst();
    return row ? { projectKey: row.project_key, projectName: row.project_name, role: row.role, invitedBy: row.invited_by, expiresAt: row.expires_at } : null;
  }

  async acceptInvite({ tokenHash, as }: AcceptInvite): Promise<AcceptResult> {
    return this.db.transaction().execute(async (tx) => {
      // Locked until this ends: the same link used twice at once is used once.
      const found = await tx
        .selectFrom("invite")
        .select(["id", "project_id", "role_id"])
        .where("token_hash", "=", tokenHash)
        .where("used_at", "is", null)
        .where("cancelled_at", "is", null)
        .where("expires_at", ">", this.accent.now())
        .$if(this.accent.rowLocks, (qb) => qb.forUpdate())
        .executeTakeFirst();
      if (!found) return { refused: "link_used" as const };
      const place = await tx.selectFrom("project").select(["key", "name"]).where("id", "=", found.project_id).executeTakeFirstOrThrow();
      const givenRole = await tx.selectFrom("role").select("name").where("id", "=", found.role_id).executeTakeFirstOrThrow();
      let account: AccountRecord;
      if ("personId" in as) {
        const had = await tx
          .selectFrom("membership")
          .innerJoin("role", "role.id", "membership.role_id")
          .select("role.name as role")
          .where("membership.project_id", "=", found.project_id)
          .where("membership.person_id", "=", as.personId)
          .executeTakeFirst();
        // Already on the project: the link is kept for whoever it was meant for.
        if (had) return { refused: "already_member" as const, role: had.role, projectName: place.name };
        const me = await tx.selectFrom("person").select(accountColumns).where("id", "=", as.personId).executeTakeFirstOrThrow();
        account = accountOut(me);
      } else {
        const existing = await tx.selectFrom("person").select(["id", "password_hash"]).where("email", "=", as.email).executeTakeFirst();
        // Local mode's people (no password) may take the email; someone who can sign in already
        // signs in first and opens the link again.
        if (existing?.password_hash) return { refused: "email_taken" as const };
        const id = existing?.id ?? randomUUID();
        if (existing) await tx.updateTable("person").set({ name: as.name, password_hash: as.passwordHash }).where("id", "=", id).execute();
        else await tx.insertInto("person").values({ id, email: as.email, name: as.name, password_hash: as.passwordHash }).execute();
        const row = await tx.selectFrom("person").select(accountColumns).where("id", "=", id).executeTakeFirstOrThrow();
        account = accountOut(row);
      }
      await tx.insertInto("membership").values({ project_id: found.project_id, person_id: account.id, role_id: found.role_id }).execute();
      await tx.updateTable("invite").set({ used_at: this.accent.now(), used_by: account.id }).where("id", "=", found.id).execute();
      await record(tx, { what: "joined", project_id: found.project_id, by_person_id: account.id, about_person_id: account.id, role: givenRole.name });
      return { joined: { person: account, projectKey: place.key } };
    });
  }

  async createKey({ projectKey, personId, roleName, name, hint, tokenHash, endsAt, by }: NewKey): Promise<NewKeyResult> {
    return this.db.transaction().execute(async (tx) => {
      const found = await tx.selectFrom("project").select("id").where("key", "=", projectKey).executeTakeFirst();
      if (!found) return "no_project" as const;
      // Locked, so the role cannot be deleted while its key is made (deleteRole).
      const given = await tx.selectFrom("role").select(["id", "name"]).where("project_id", "=", found.id).where("name", "=", roleName).$if(this.accent.rowLocks, (qb) => qb.forUpdate()).executeTakeFirst();
      if (!given) return "no_role" as const;
      // The person's row is locked for the count, so two keys made at once count each other.
      await tx.selectFrom("person").select("id").where("id", "=", personId).$if(this.accent.rowLocks, (qb) => qb.forUpdate()).execute();
      const working = await tx
        .selectFrom("access_key")
        .select((eb) => eb.fn.countAll<number>().as("n"))
        .where("access_key.project_id", "=", found.id)
        .where("access_key.person_id", "=", personId)
        .where(this.keyWorks())
        .executeTakeFirstOrThrow();
      if (Number(working.n) >= KEYS_PER_PERSON) return "too_many" as const;
      const made = { id: randomUUID() };
      await tx
        .insertInto("access_key")
        .values({ id: made.id, project_id: found.id, person_id: personId, role_id: given.id, role_name: given.name, name, hint, token_hash: tokenHash, ends_at: endsAt })
        .execute();
      await record(tx, { what: "key_made", project_id: found.id, by_person_id: by, about_person_id: personId, role: given.name, note: name });
      const row = await tx.selectFrom("access_key").innerJoin("person", "person.id", "access_key.person_id").select(keyColumns).where("access_key.id", "=", made.id).executeTakeFirstOrThrow();
      return keyOut(row);
    });
  }

  async findKey(tokenHash: string): Promise<KeyAuth | null> {
    const row = await this.db
      .selectFrom("access_key")
      .innerJoin("project", "project.id", "access_key.project_id")
      .innerJoin("person", "person.id", "access_key.person_id")
      .leftJoin("role", "role.id", "access_key.role_id")
      .select([...accountColumns, "access_key.id as key_id", "project.key as project_key", "role.permissions as role_permissions", "access_key.ends_at", "access_key.turned_off_at"])
      .where("access_key.token_hash", "=", tokenHash)
      .executeTakeFirst();
    if (!row) return null;
    return {
      id: row.key_id,
      projectKey: row.project_key,
      person: accountOut(row),
      rolePermissions: row.role_permissions === null ? null : (row.role_permissions as Permission[]),
      endsAt: row.ends_at,
      turnedOff: row.turned_off_at !== null,
      member: await this.memberAccess(row.id, row.project_key),
    };
  }

  async createWidgetToken(input: NewWidgetToken): Promise<boolean> {
    const found = await this.db.selectFrom("project").select("id").where("key", "=", input.projectKey).executeTakeFirst();
    if (!found) return false;
    await this.db
      .insertInto("widget_token")
      .values({ project_id: found.id, person_id: input.personId, origin: input.origin, token_hash: input.tokenHash, expires_at: input.expiresAt })
      .execute();
    return true;
  }

  async findWidgetToken(tokenHash: string): Promise<WidgetAuth | null> {
    const row = await this.db
      .selectFrom("widget_token")
      .innerJoin("project", "project.id", "widget_token.project_id")
      .innerJoin("person", "person.id", "widget_token.person_id")
      .select([...accountColumns, "widget_token.id as token_id", "project.key as project_key", "project.allowed_origins", "widget_token.expires_at", "widget_token.ended_at"])
      .where("widget_token.token_hash", "=", tokenHash)
      .executeTakeFirst();
    if (!row) return null;
    return {
      id: row.token_id,
      projectKey: row.project_key,
      allowedOrigins: row.allowed_origins,
      person: accountOut(row),
      expiresAt: row.expires_at,
      ended: row.ended_at !== null,
      member: await this.memberAccess(row.id, row.project_key),
    };
  }

  async widgetTokenUsed(id: string): Promise<void> {
    await this.db
      .updateTable("widget_token")
      .set({ last_used_at: this.accent.now() })
      .where("id", "=", id)
      .where((eb) => eb.or([eb("last_used_at", "is", null), eb("last_used_at", "<", this.accent.minuteAgo())]))
      .execute();
  }

  async endWidgetToken(id: string): Promise<void> {
    await this.db.updateTable("widget_token").set({ ended_at: this.accent.now() }).where("id", "=", id).where("ended_at", "is", null).execute();
  }

  async endWidgetTokens(projectKey: string, personId: string, by: string): Promise<number> {
    return this.db.transaction().execute(async (tx) => {
      const found = await tx.selectFrom("project").select("id").where("key", "=", projectKey).executeTakeFirst();
      if (!found) return 0;
      const ended = await tx
        .updateTable("widget_token")
        .set({ ended_at: this.accent.now() })
        .where("project_id", "=", found.id)
        .where("person_id", "=", personId)
        .where("ended_at", "is", null)
        .where("expires_at", ">", this.accent.now())
        .executeTakeFirstOrThrow();
      const count = changed(ended);
      if (count) await record(tx, { what: "widget_signed_out", project_id: found.id, by_person_id: by, about_person_id: personId, note: String(count) });
      return count;
    });
  }

  async keyUsed(keyId: string): Promise<void> {
    await this.db
      .updateTable("access_key")
      .set({ last_used_at: this.accent.now() })
      .where("id", "=", keyId)
      .where((eb) => eb.or([eb("last_used_at", "is", null), eb("last_used_at", "<", this.accent.minuteAgo())]))
      .execute();
  }

  async listKeys(projectKey: string, personId: string | null): Promise<KeyRecord[]> {
    const rows = await this.db
      .selectFrom("access_key")
      .innerJoin("project", "project.id", "access_key.project_id")
      .innerJoin("person", "person.id", "access_key.person_id")
      .select(keyColumns)
      .where("project.key", "=", projectKey)
      .$if(personId !== null, (qb) => qb.where("access_key.person_id", "=", personId!))
      .orderBy(sql`case when ${this.keyWorks()} then 0 else 1 end`)
      .orderBy("access_key.created_at", "desc")
      .execute();
    return rows.map(keyOut);
  }

  async findKeyOn(projectKey: string, keyId: string): Promise<KeyRecord | null> {
    if (!isId(keyId)) return null;
    const row = await this.db
      .selectFrom("access_key")
      .innerJoin("project", "project.id", "access_key.project_id")
      .innerJoin("person", "person.id", "access_key.person_id")
      .select(keyColumns)
      .where("project.key", "=", projectKey)
      .where("access_key.id", "=", keyId)
      .executeTakeFirst();
    return row ? keyOut(row) : null;
  }

  async turnOffKey(projectKey: string, keyId: string, by: string): Promise<boolean> {
    if (!isId(keyId)) return false;
    return this.db.transaction().execute(async (tx) => {
      const found = await tx.selectFrom("project").select("id").where("key", "=", projectKey).executeTakeFirst();
      if (!found) return false;
      const turned = await tx
        .updateTable("access_key")
        .set({ turned_off_at: this.accent.now(), turned_off_by: by })
        .where("id", "=", keyId)
        .where("project_id", "=", found.id)
        .where("turned_off_at", "is", null)
        .executeTakeFirstOrThrow();
      if (changed(turned) === 0) return false;
      const off = await tx.selectFrom("access_key").select(["person_id", "role_name", "name"]).where("id", "=", keyId).executeTakeFirstOrThrow();
      await record(tx, { what: "key_turned_off", project_id: found.id, by_person_id: by, about_person_id: off.person_id, role: off.role_name, note: off.name });
      return true;
    });
  }

  async createComment({ projectId, author, data, codeLocation, clearedByAuthor }: CreateComment): Promise<CreateCommentResult> {
    const earlier = await this.idByClient(projectId, data.client_id);
    if (earlier) return { comment: (await this.byId(earlier))!, created: false };
    const url = new URL(data.page.url);
    const json = this.accent.json;
    try {
      const id = await this.db.transaction().execute(async (tx) => {
        // First, raises the project's next number and reads the one taken. The raise locks the
        // project's row until this transaction ends, so a second comment waits here and gets the
        // number after. It comes first: on MySQL, adding a row that points at the project (the
        // environment below) takes a shared lock on the project's row, and two comments each holding
        // that and then both waiting to raise the number would be a deadlock (D-128).
        const raised = await tx
          .updateTable("project")
          .set((eb) => ({ next_comment_number: eb("next_comment_number", "+", 1) }))
          .where("id", "=", projectId)
          .executeTakeFirstOrThrow();
        const taken = changed(raised) ? await tx.selectFrom("project").select([sql<number>`next_comment_number - 1`.as("n"), "page_names"]).where("id", "=", projectId).executeTakeFirst() : undefined;
        if (!taken) throw new Error(`Pinpoint: project ${projectId} vanished while a comment was made.`);
        // The environment is made the first time it is used.
        await addUnlessThere(tx, this.accent, "environment", [{ id: randomUUID(), project_id: projectId, name: data.environment }], "id");
        const env = await tx.selectFrom("environment").select("id").where("project_id", "=", projectId).where("name", "=", data.environment).executeTakeFirstOrThrow();
        const row = { id: randomUUID() };
        await tx
          .insertInto("comment")
          .values({
            id: row.id,
            project_id: projectId,
            number: taken.n,
            client_id: data.client_id,
            environment_id: env.id,
            commit: data.commit,
            changed: data.changed,
            author_id: author.personId,
            author_key_id: author.keyId,
            kind: data.kind,
            title: data.title,
            text: data.text,
            page_url: data.page.url,
            page_path: url.pathname + url.search,
            page_group: pageGroupOf(url.pathname, taken.page_names ?? []),
            page_title: data.page.title,
            viewport: json(data.page.viewport),
            browser: data.page.browser,
            app_context: json(data.app_context),
            anchor: json(data.anchor),
            plain_name: data.plain_name,
            tag: data.tag,
            code_location: json(codeLocation),
            requests: json(data.requests),
            errors: json(data.errors),
            steps: json(data.steps),
            passed_to: data.for_person ?? null,
          })
          .execute();
        const by = { comment_id: row.id, actor_person_id: author.personId, actor_key_id: author.keyId };
        await addEvent(tx, this.accent, { ...by, type: "created", to_status: "open" });
        // Who it is for, then each person named with @ (D-169), checked by the route beforehand.
        if (data.for_person) await addEvent(tx, this.accent, { ...by, type: "passed", to_person_id: data.for_person });
        for (const person of data.tagged ?? []) await addEvent(tx, this.accent, { ...by, type: "tagged", to_person_id: person });
        if (clearedByAuthor) await addEvent(tx, this.accent, { ...by, type: "cleared" });
        await addWords(tx, this.accent, row.id, commentWords({ title: data.title, text: data.text, plainName: data.plain_name, pagePath: url.pathname, codeLocation }), { projectId });
        return row.id;
      });
      return { comment: (await this.byId(id))!, created: true };
    } catch (error) {
      // Two sends of the same comment at the same moment: the second finds the first.
      if (this.accent.brokenUnique(error) === "comment_project_client") {
        const id = await this.idByClient(projectId, data.client_id);
        if (id) return { comment: (await this.byId(id))!, created: false };
      }
      throw error;
    }
  }

  async getComment(number: string): Promise<Comment | null> {
    const ref = await this.findCommentRef(number);
    return ref ? this.byId(ref.id) : null;
  }

  async findCommentRef(number: string): Promise<CommentRef | null> {
    const parsed = parseNumber(number);
    if (!parsed) return null;
    const row = await this.db
      .selectFrom("comment")
      .innerJoin("project", "project.id", "comment.project_id")
      .select("comment.id")
      .where("project.key", "=", parsed.projectKey)
      .where("comment.number", "=", parsed.n)
      .executeTakeFirst();
    return row ? { id: row.id, number: formatNumber(parsed.projectKey, parsed.n), projectKey: parsed.projectKey } : null;
  }

  // A project's comments narrowed by a filter, all of it or all but one part (the counts leave out
  // the part they count). The list and the counts read from it, so they never disagree.
  private filtered(projectKey: string, f: CommentFilter, except?: FacetName) {
    return this.db
      .selectFrom("comment")
      .innerJoin("project", "project.id", "comment.project_id")
      .innerJoin("environment", "environment.id", "comment.environment_id")
      .where("project.key", "=", projectKey)
      .$if(f.environment !== undefined && except !== "environment", (qb) => qb.where("environment.name", "=", f.environment!))
      .$if(f.status !== undefined && except !== "status", (qb) => qb.where(inList("comment.status", f.status!)))
      .$if(f.kind !== undefined && except !== "kind", (qb) => qb.where(inList("comment.kind", f.kind!)))
      .$if(f.claimedBy !== undefined, (qb) => qb.where("comment.claimed_by", "=", f.claimedBy!))
      .$if(f.claimed !== undefined && except !== "claimed", (qb) => qb.where(inList("comment.claimed_by", f.claimed!)))
      .$if(f.author !== undefined && except !== "author", (qb) => qb.where(inList("comment.author_id", f.author!)))
      .$if(f.group !== undefined && except !== "group", (qb) => qb.where("comment.page_group", "=", f.group!))
      .$if(f.number !== undefined, (qb) => qb.where("comment.number", "=", f.number!))
      // Every searched word, as itself or a word close to it (D-151).
      // Each a list of the project's comments holding it, read from the index alone: no subquery
      // looks back at the comment (TiDB cannot), and the (project, word) index answers it.
      .$if(f.words !== undefined, (qb) =>
        f.words!.reduce(
          (q, w) =>
            q.where(
              "comment.id",
              "in",
              this.db.selectFrom("comment_word").select("comment_word.comment_id").where("comment_word.project_id", "=", this.projectIdOf(projectKey)).where("comment_word.word", "in", w.close),
            ),
          qb,
        ),
      )
      .$if(f.since !== undefined, (qb) => qb.where("comment.created_at", ">=", f.since!))
      .$if(f.until !== undefined, (qb) => qb.where("comment.created_at", "<", f.until!))
      .$if(f.page !== undefined, (qb) =>
        qb.where((eb) => eb.or([eb("comment.page_path", "=", f.page!), this.accent.startsWith("comment.page_path", `${f.page!}?`)])),
      )
      // The file itself, or anything inside the folder, in any of its places: drawn at, used at,
      // leading.
      .$if(f.file !== undefined, (qb) => qb.where(this.accent.placeIn("comment.code_location", f.file!)))
      // What waits on whoever asks (D-175, FOR_ME_OPEN).
      .$if(f.forMe === true && f.me !== undefined, (qb) => qb.where(this.forMe(f.me!)));
  }

  // What waits on a person (D-175, FOR_ME_OPEN), for the list's filter and the home's cards. The
  // comments tagging them are read from the events on their own, by the person (event_to_person):
  // no subquery looks back at the comment.
  private forMe(me: string) {
    const tagging = this.db.selectFrom("event").select("event.comment_id").where("event.to_person_id", "=", me).where("event.type", "=", "tagged");
    return (eb: ExpressionBuilder<Database, "comment">) =>
      eb.or([
        eb.and([eb("comment.status", "in", [...FOR_ME_OPEN]), eb.or([eb("comment.passed_to", "=", me), eb("comment.id", "in", tagging)])]),
        eb.and([eb("comment.status", "=", "reopened"), eb("comment.claimed_by", "=", me)]),
        eb.and([eb("comment.status", "in", [...FOR_ME_TO_CHECK]), eb("comment.author_id", "=", me)]),
      ]);
  }

  // How well a comment fits a search: for each word, the weight of the best place it was found in,
  // doubled when it is the word itself rather than a word close to it (D-151).
  // One table of comment and score, joined to the list: each word's best per comment, added up.
  private scores(projectKey: string, words: SearchedWord[]) {
    const project = this.projectIdOf(projectKey);
    const each = words.map(
      (w) =>
        sql`select cw.comment_id, max(case when cw.word = ${w.word} then cw.weight * 2 else cw.weight end) as best from comment_word cw where cw.project_id = ${project} and cw.word in (${sql.join(w.close)}) group by cw.comment_id`,
    );
    return sql<{ comment_id: string; score: number }>`(select s.comment_id, sum(s.best) as score from (${sql.join(each, sql` union all `)}) s group by s.comment_id)`.as("ranked");
  }

  private projectIdOf(projectKey: string) {
    return this.db.selectFrom("project").select("project.id").where("project.key", "=", projectKey);
  }

  async listComments(projectKey: string, page: CommentFilter): Promise<PageOf<CommentSummary>> {
    const ranked = page.words !== undefined && page.words.length > 0;
    const before = ranked || page.next === undefined ? null : fromCursor(page.next);
    const after = ranked && page.next !== undefined ? fromRankedCursor(page.next) : null;
    const score = ranked ? sql<number>`coalesce(ranked.score, 0)` : sql<number>`0`;
    const rows = await this.filtered(projectKey, page)
      .$if(ranked, (qb) => qb.leftJoin(this.scores(projectKey, page.words!), (join) => join.onRef("ranked.comment_id", "=", "comment.id")))
      .innerJoin("person", "person.id", "comment.author_id")
      .leftJoin("person as claimer", "claimer.id", "comment.claimed_by")
      .leftJoin("person as passee", "passee.id", "comment.passed_to")
      .select((eb) => [
        "comment.number",
        "comment.kind",
        "comment.status",
        "comment.title",
        "comment.text",
        this.shownName("person.name", "comment.author_key_id").as("author_name"),
        this.shownName("claimer.name", "comment.claimed_key_id").as("claimer_name"),
        "passee.name as passee_name",
        "environment.name as environment",
        "comment.plain_name",
        "comment.created_at",
        "comment.updated_at",
        "comment.page_url",
        "comment.page_group",
        "comment.code_location",
        // When it was last claimed: the newest "claimed" line of its thread.
        eb.selectFrom("event").select((e) => e.fn.max("event.created_at").as("at")).whereRef("event.comment_id", "=", "comment.id").where("event.type", "=", "claimed").as("claimed_at"),
        score.as("score"),
      ])
      .$if(before !== null, (qb) => qb.where("comment.number", "<", before!))
      // Ranked: after the last one given, by score, then number.
      .$if(after !== null, (qb) => qb.where((eb) => eb.or([eb(score, "<", after!.score), eb.and([eb(score, "=", after!.score), eb("comment.number", "<", after!.number)])])))
      .$if(ranked, (qb) => qb.orderBy(score, "desc"))
      .orderBy("comment.number", "desc")
      .limit(page.limit + 1)
      .execute();
    const items = rows.slice(0, page.limit).map((row) => ({
      number: formatNumber(projectKey, row.number),
      kind: row.kind,
      status: row.status,
      title: row.title,
      text: row.text,
      author: { name: row.author_name },
      environment: row.environment,
      plain_name: row.plain_name,
      created_at: row.created_at.toISOString(),
      updated_at: row.updated_at.toISOString(),
      page_url: row.page_url,
      page_group: row.page_group,
      leading: row.code_location.leading,
      // Being worked on, or reopened for whoever worked on it last (D-166).
      claimed_by: (row.status === "in_progress" || row.status === "reopened") && row.claimer_name !== null ? { name: row.claimer_name } : null,
      claimed_at: row.status === "in_progress" && row.claimed_at ? new Date(row.claimed_at).toISOString() : null,
      passed_to: row.passee_name === null ? null : { name: row.passee_name },
    }));
    const last = rows[page.limit - 1];
    const more = rows.length > page.limit && last;
    return { items, next: more ? (ranked ? rankedCursorFor(Number(last.score), last.number) : cursorFor(last.number)) : null };
  }

  async pinsOn(projectKey: string, environment: EnvironmentName, page: string, me: string, limit: number): Promise<Pins> {
    const rows = await this.filtered(projectKey, { limit, environment, page })
      .innerJoin("person", "person.id", "comment.author_id")
      .leftJoin("person as claimer", "claimer.id", "comment.claimed_by")
      .leftJoin("person as holder", "holder.id", "comment.passed_to")
      .select([
        "comment.id",
        "comment.number",
        "comment.kind",
        "comment.status",
        "comment.title",
        "comment.text",
        "comment.commit",
        "comment.anchor",
        "comment.plain_name",
        "comment.created_at",
        "comment.author_id",
        "comment.claimed_by",
        "comment.passed_to",
        this.shownName("person.name", "comment.author_key_id").as("author_name"),
        this.shownName("claimer.name", "comment.claimed_key_id").as("claimer_name"),
        "holder.name as holder_name",
      ])
      .orderBy("comment.number", "desc")
      .limit(limit + 1)
      .execute();
    const shown = rows.slice(0, limit);
    // Each one's close-up, for a pin that cannot be placed (8.3).
    const closeUps = shown.length
      ? await this.db
          .selectFrom("picture")
          .select(["comment_id", "id"])
          .where(inList("comment_id", shown.map((r) => r.id)))
          .where("kind", "=", "close_up")
          .where("removed_at", "is", null)
          .execute()
      : [];
    const closeUpOf = new Map(closeUps.map((p) => [p.comment_id, p.id]));
    // Those that tag the asker (D-169), for the "mine" filter.
    const taggedMe = shown.length
      ? new Set(
          (await this.db.selectFrom("event").select("comment_id").where(inList("comment_id", shown.map((r) => r.id))).where("type", "=", "tagged").where("to_person_id", "=", me).execute()).map((e) => e.comment_id),
        )
      : new Set<string>();
    const items = shown.map(
      (r): Pin => ({
        number: formatNumber(projectKey, r.number),
        kind: r.kind,
        status: r.status,
        title: r.title,
        text: r.text,
        author: { name: r.author_name },
        commit: r.commit,
        anchor: r.anchor,
        plain_name: r.plain_name,
        claimed_by: r.claimer_name === null ? null : { name: r.claimer_name },
        passed_to: r.holder_name === null ? null : { name: r.holder_name },
        created_at: r.created_at.toISOString(),
        close_up: closeUpOf.get(r.id) ?? null,
        mine: { made: r.author_id === me, claimed: r.claimed_by === me, passed: r.passed_to === me, tagged: taggedMe.has(r.id) },
      }),
    );
    return { items, more: rows.length > limit };
  }

  async fillSearchWords(): Promise<void> {
    let after: string | null = null;
    for (;;) {
      let query = this.db.selectFrom("comment").select(["id", "project_id", "title", "text", "plain_name", "page_path", "code_location"]);
      // Paged by id; the first page has no id to start after ("" is no uuid to Postgres).
      if (after !== null) query = query.where("id", ">", after);
      const comments = await query
        .where((eb) => eb.not(eb.exists(eb.selectFrom("comment_word").select("comment_word.word").whereRef("comment_word.comment_id", "=", "comment.id"))))
        .orderBy("id")
        .limit(REGROUP_SLICE)
        .execute();
      if (comments.length === 0) return;
      after = comments[comments.length - 1]!.id;
      const lines = await this.db.selectFrom("event").select(["comment_id", "text"]).where("comment_id", "in", comments.map((c) => c.id)).where("text", "is not", null).execute();
      for (const c of comments) {
        const words = new Map(commentWords({ title: c.title, text: c.text, plainName: c.plain_name, pagePath: c.page_path, codeLocation: c.code_location }).map((w) => [w.word, w]));
        for (const line of lines) if (line.comment_id === c.id) for (const w of laterWords(line.text ?? "")) if (!words.has(w.word)) words.set(w.word, w);
        // A comment with no word at all ("!!!") has nothing to add, now or at the next start.
        if (words.size === 0) continue;
        await this.db.transaction().execute((tx) => addWords(tx, this.accent, c.id, [...words.values()], { projectId: c.project_id }));
      }
      if (comments.length < REGROUP_SLICE) return;
    }
  }

  async projectWords(projectKey: string): Promise<string[]> {
    const rows = await this.db
      .selectFrom("comment_word")
      .innerJoin("project", "project.id", "comment_word.project_id")
      .select("comment_word.word")
      .distinct()
      .where("project.key", "=", projectKey)
      .execute();
    return rows.map((r) => r.word);
  }

  async commentFacets(projectKey: string, f: CommentFilter): Promise<CommentFacets> {
    const count = (n: unknown) => Number(n);
    const byCount = <T extends { count: number }>(rows: T[], name: (row: T) => string) => rows.sort((a, b) => b.count - a.count || name(a).localeCompare(name(b)));
    const [total, status, kind, environment, group, author, claimed, forMe] = await Promise.all([
      this.filtered(projectKey, f).select((eb) => eb.fn.countAll<number>().as("count")).executeTakeFirst(),
      this.filtered(projectKey, f, "status").select((eb) => ["comment.status as value", eb.fn.countAll<number>().as("count")]).groupBy("comment.status").execute(),
      this.filtered(projectKey, f, "kind").select((eb) => ["comment.kind as value", eb.fn.countAll<number>().as("count")]).groupBy("comment.kind").execute(),
      this.filtered(projectKey, f, "environment").select((eb) => ["environment.name as value", eb.fn.countAll<number>().as("count")]).groupBy("environment.name").execute(),
      this.filtered(projectKey, f, "group").select((eb) => ["comment.page_group as value", eb.fn.countAll<number>().as("count")]).groupBy("comment.page_group").execute(),
      this.filtered(projectKey, f, "author")
        .innerJoin("person", "person.id", "comment.author_id")
        .select((eb) => ["person.id as id", "person.name as name", eb.fn.countAll<number>().as("count")])
        .groupBy(["person.id", "person.name"])
        .execute(),
      this.filtered(projectKey, f, "claimed")
        .innerJoin("person", "person.id", "comment.claimed_by")
        .select((eb) => ["person.id as id", "person.name as name", eb.fn.countAll<number>().as("count")])
        .groupBy(["person.id", "person.name"])
        .execute(),
      // What picking For you gives: everything else as it is, and only what waits on whoever asks.
      f.me === undefined ? Promise.resolve({ count: 0 }) : this.filtered(projectKey, { ...f, forMe: true }).select((eb) => eb.fn.countAll<number>().as("count")).executeTakeFirst(),
    ]);
    const values = <V>(rows: { value: V; count: unknown }[]) => byCount(rows.map((r) => ({ value: r.value, count: count(r.count) })), (r) => String(r.value));
    const people = (rows: { id: string; name: string; count: unknown }[]) => byCount(rows.map((r) => ({ id: r.id, name: r.name, count: count(r.count) })), (r) => r.name);
    return {
      total: count(total?.count ?? 0),
      status: values(status),
      kind: values(kind),
      environment: values(environment),
      group: values(group),
      author: people(author),
      claimed: people(claimed),
      for_me: count(forMe?.count ?? 0),
    };
  }

  async environmentCounts(projectKey: string): Promise<{ environment: EnvironmentName; count: number }[]> {
    const rows = await this.db
      .selectFrom("comment")
      .innerJoin("project", "project.id", "comment.project_id")
      .innerJoin("environment", "environment.id", "comment.environment_id")
      .select((eb) => ["environment.name as environment", eb.fn.countAll<number>().as("count")])
      .where("project.key", "=", projectKey)
      .groupBy("environment.name")
      .execute();
    return rows.map((row) => ({ environment: row.environment, count: Number(row.count) }));
  }

  async addReply(commentId: string, actor: Actor, text: string): Promise<void> {
    await this.db.transaction().execute(async (tx) => {
      // The comment changed first, so this transaction holds its row while the reply takes its place.
      await tx.updateTable("comment").set({ updated_at: this.accent.now() }).where("id", "=", commentId).execute();
      await addEvent(tx, this.accent, { comment_id: commentId, actor_person_id: actor.personId, actor_key_id: actor.keyId, type: "reply", text });
    });
  }

  async clearForAgents(commentId: string, actor: Actor): Promise<boolean> {
    return this.db.transaction().execute(async (tx) => {
      // The comment changed first, so this transaction holds its row: two clears at once add one line.
      await tx.updateTable("comment").set({ updated_at: this.accent.now() }).where("id", "=", commentId).execute();
      const seen = await tx.selectFrom("event").select("id").where("comment_id", "=", commentId).where("type", "=", "cleared").executeTakeFirst();
      if (seen) return false;
      await addEvent(tx, this.accent, { comment_id: commentId, actor_person_id: actor.personId, actor_key_id: actor.keyId, type: "cleared" });
      return true;
    });
  }

  async clearedAmong(projectKey: string, numbers: readonly string[]): Promise<Set<string>> {
    const ns = numbers.map(parseNumber).filter((p): p is NonNullable<typeof p> => p !== null && p.projectKey === projectKey).map((p) => p.n);
    if (ns.length === 0) return new Set();
    const rows = await this.db
      .selectFrom("comment")
      .innerJoin("project", "project.id", "comment.project_id")
      .innerJoin("event", "event.comment_id", "comment.id")
      .select("comment.number")
      .distinct()
      .where("project.key", "=", projectKey)
      .where("comment.number", "in", ns)
      .where("event.type", "=", "cleared")
      .execute();
    return new Set(rows.map((r) => formatNumber(projectKey, Number(r.number))));
  }

  async moveComment(commentId: string, actor: Actor, move: Move): Promise<MoveRefused | null> {
    return this.db.transaction().execute(async (tx) => {
      // The row stays locked until this transaction ends: a second change at the same moment
      // waits here, then reads the status this one left.
      const row = await tx.selectFrom("comment").select(["status", "kind", "claimed_by", "author_id", "passed_to"]).where("id", "=", commentId).$if(this.accent.rowLocks, (qb) => qb.forUpdate()).executeTakeFirst();
      if (!row) throw new Error(`Pinpoint: comment ${commentId} vanished while it was changed.`);
      const claimedByActor = row.claimed_by === actor.personId;
      const authoredByActor = row.author_id === actor.personId;
      // Works on it, or it was passed on to them (D-177).
      const holdsIt = claimedByActor || row.passed_to === actor.personId;
      const fits = move.from.includes(row.status) && (move.onlyKind === null || row.kind === move.onlyKind) && (!move.onlyClaimer || claimedByActor) && (!move.onlyAuthor || authoredByActor) && (!move.onlyHolder || row.status !== "in_progress" || holdsIt);
      if (!fits) return { status: row.status, kind: row.kind, claimedByActor, authoredByActor, holdsIt };
      await tx
        .updateTable("comment")
        .set({
          status: move.to,
          updated_at: this.accent.now(),
          ...(move.claim === "set" ? { claimed_by: actor.personId, claimed_key_id: actor.keyId } : move.claim === "clear" ? { claimed_by: null, claimed_key_id: null } : {}),
          ...(move.setsFix ? { fix_commit: move.fixCommit } : {}),
        })
        .where("id", "=", commentId)
        .execute();
      await addEvent(tx, this.accent, {
        comment_id: commentId,
        actor_person_id: actor.personId,
        actor_key_id: actor.keyId,
        type: move.event.type,
        text: move.event.text,
        from_status: row.status,
        to_status: move.to,
        commit: move.event.commit,
        // A claim of a comment someone else last held names them: "took it over from" (D-166).
        to_person_id: move.claim === "set" ? takenFrom(row.claimed_by, actor.personId) : null,
      });
      // A fix whose commit is already deployed where the comment was made is live at once.
      if (move.to === "fixed") await liveIfShipped(tx, this.accent, commentId);
      return null;
    });
  }

  async passComment(commentId: string, actor: Actor, to: string, note: string, most: number | null, anyone: boolean): Promise<PassRefused | null> {
    return this.db.transaction().execute(async (tx) => {
      // Locked like a status change, so two passes at the same moment are counted one after the other.
      const row = await tx.selectFrom("comment").select(["status", "claimed_by", "passed_to"]).where("id", "=", commentId).$if(this.accent.rowLocks, (qb) => qb.forUpdate()).executeTakeFirst();
      if (!row) throw new Error(`Pinpoint: comment ${commentId} vanished while it was passed on.`);
      if (row.status === "accepted" || row.status === "wont_do") return { why: "closed", status: row.status };
      if (row.status === "in_progress" && !anyone && row.claimed_by !== actor.personId && row.passed_to !== actor.personId) return { why: "held" };
      const counted = await tx.selectFrom("event").select((eb) => eb.fn.countAll().as("n")).where("comment_id", "=", commentId).where("type", "=", "passed").executeTakeFirst();
      const passes = Number(counted?.n ?? 0);
      if (most !== null && passes >= most) return { why: "limit", passes };
      await tx.updateTable("comment").set({ passed_to: to, updated_at: this.accent.now() }).where("id", "=", commentId).execute();
      await addEvent(tx, this.accent, { comment_id: commentId, actor_person_id: actor.personId, actor_key_id: actor.keyId, type: "passed", text: note, to_person_id: to });
      return null;
    });
  }

  async addLink(commentId: string, actor: Actor, url: string, label: string | null, most: number): Promise<ExtraRefused | null> {
    return this.addExtra(commentId, actor, most, { kind: "link", url, label, storage_key: null, width: null, height: null, bytes: null }, url);
  }

  async addExtraImage(image: NewExtraImage, most: number): Promise<ExtraRefused | null> {
    return this.addExtra(image.commentId, image.actor, most, { kind: "image", url: null, label: null, storage_key: image.storageKey, width: image.width, height: image.height, bytes: image.bytes }, null, image.id);
  }

  // One extra and its thread line, counted with the comment's row locked (D-156).
  private async addExtra(commentId: string, actor: Actor, most: number, extra: Pick<Insertable<ExtraTable>, "kind" | "url" | "label" | "storage_key" | "width" | "height" | "bytes">, line: string | null, id: string = randomUUID()): Promise<ExtraRefused | null> {
    return this.db.transaction().execute(async (tx) => {
      const row = await tx.selectFrom("comment").select("id").where("id", "=", commentId).$if(this.accent.rowLocks, (qb) => qb.forUpdate()).executeTakeFirst();
      if (!row) throw new Error(`Pinpoint: comment ${commentId} vanished while something was added to it.`);
      const counted = await tx.selectFrom("extra").select((eb) => eb.fn.countAll().as("n")).where("comment_id", "=", commentId).executeTakeFirst();
      const count = Number(counted?.n ?? 0);
      if (count >= most) return { why: "limit", count };
      await tx.insertInto("extra").values({ id, comment_id: commentId, added_by: actor.personId, added_key_id: actor.keyId, ...extra }).execute();
      await addEvent(tx, this.accent, { comment_id: commentId, actor_person_id: actor.personId, actor_key_id: actor.keyId, type: "extra_added", text: line });
      await tx.updateTable("comment").set({ updated_at: this.accent.now() }).where("id", "=", commentId).execute();
      return null;
    });
  }

  async findExtraImage(id: string): Promise<ExtraFile | null> {
    if (!isId(id)) return null;
    const row = await this.db
      .selectFrom("extra")
      .innerJoin("comment", "comment.id", "extra.comment_id")
      .innerJoin("project", "project.id", "comment.project_id")
      .select(["extra.id", "extra.storage_key", "project.key as project_key"])
      .where("extra.id", "=", id)
      .where("extra.kind", "=", "image")
      .executeTakeFirst();
    return row && row.storage_key ? { id: row.id, storageKey: row.storage_key, projectKey: row.project_key } : null;
  }

  async passTargets(projectKey: string): Promise<PassTarget[]> {
    const members = await this.db
      .selectFrom("membership")
      .innerJoin("project", "project.id", "membership.project_id")
      .innerJoin("role", "role.id", "membership.role_id")
      .innerJoin("person", "person.id", "membership.person_id")
      .select(["person.id", "person.name", "role.permissions"])
      .where("project.key", "=", projectKey)
      .where("person.disabled_at", "is", null)
      .execute();
    const owners = await this.db.selectFrom("person").select(["id", "name"]).where("owner", "=", true).where("disabled_at", "is", null).execute();
    return passTargetsOf(members, owners);
  }

  async linkCommit(
    commentId: string,
    actor: Actor,
    named: NamedCommit,
    plan: (state: CommitState) => CommitPlan,
  ): Promise<"fixed" | "live" | "mentioned" | "already"> {
    return this.db.transaction().execute(async (tx) => {
      // Locked like a status change, so a hook and a deploy report sending the same commit at the
      // same moment link it once.
      const row = await tx.selectFrom("comment").select(["status", "claimed_by", "passed_to"]).where("id", "=", commentId).$if(this.accent.rowLocks, (qb) => qb.forUpdate()).executeTakeFirst();
      if (!row) throw new Error(`Pinpoint: comment ${commentId} vanished while a commit was linked.`);
      // Every link and mention is a thread line holding its commit (a fix linked by hand too).
      const seen = await tx
        .selectFrom("event")
        .select("id")
        .where("comment_id", "=", commentId)
        .where("commit", "=", named.commit)
        .where("type", "in", ["fix_linked", "commit_mentioned"])
        .limit(1)
        .executeTakeFirst();
      if (seen) return "already";
      const who = { comment_id: commentId, actor_person_id: actor.personId, actor_key_id: actor.keyId };
      const planned = plan({ status: row.status, claimedByActor: row.claimed_by === actor.personId, passedToActor: row.passed_to === actor.personId });
      if (planned.kind === "mention") {
        const text = planned.note ? `${named.line}\n\n${planned.note}` : named.line;
        await addEvent(tx, this.accent, { ...who, type: "commit_mentioned", text, commit: named.commit });
        await tx.updateTable("comment").set({ updated_at: this.accent.now() }).where("id", "=", commentId).execute();
        return "mentioned";
      }
      if (planned.claimFirst) await addEvent(tx, this.accent, { ...who, type: "claimed", from_status: row.status, to_status: "in_progress", to_person_id: takenFrom(row.claimed_by, actor.personId) });
      // From in progress, or straight from open or reopened when a deploy links it (D-118).
      const from = planned.claimFirst ? "in_progress" : row.status;
      const said = planned.note ? `${named.line}\n\n${planned.note}` : named.line;
      await addEvent(tx, this.accent, { ...who, type: "fix_linked", text: said, from_status: from, to_status: "fixed", commit: named.commit });
      await tx
        .updateTable("comment")
        .set({ status: "fixed", fix_commit: named.commit, updated_at: this.accent.now(), ...(planned.claimFirst ? { claimed_by: actor.personId, claimed_key_id: actor.keyId } : {}) })
        .where("id", "=", commentId)
        .execute();
      return (await liveIfShipped(tx, this.accent, commentId)) ? "live" : "fixed";
    });
  }

  async addPicture(input: NewPicture): Promise<{ picture: PictureRecord; created: boolean }> {
    const tried = await addUnlessThere(
      this.db,
      this.accent,
      "picture",
      [{ id: input.id, comment_id: input.commentId, kind: input.kind, storage_key: input.storageKey, width: input.width, height: input.height, bytes: input.bytes, mixed: input.mixed }],
      "id",
    );
    const projectKey = await this.projectKeyOfComment(input.commentId);
    if (tried) {
      const row = await this.db.selectFrom("picture").selectAll().where("id", "=", input.id).executeTakeFirstOrThrow();
      return { picture: pictureOut(row, projectKey), created: true };
    }
    const kept = await this.db.selectFrom("picture").selectAll().where("comment_id", "=", input.commentId).where("kind", "=", input.kind).executeTakeFirstOrThrow();
    return { picture: pictureOut(kept, projectKey), created: false };
  }

  async findPicture(id: string): Promise<PictureRecord | null> {
    if (!isId(id)) return null;
    const row = await this.db
      .selectFrom("picture")
      .innerJoin("comment", "comment.id", "picture.comment_id")
      .innerJoin("project", "project.id", "comment.project_id")
      .selectAll("picture")
      .select("project.key as project_key")
      .where("picture.id", "=", id)
      .where("picture.removed_at", "is", null)
      .executeTakeFirst();
    return row ? pictureOut(row, row.project_key) : null;
  }

  // ---------- Review builds (design.md 4.6, D-018, M3 step 7) ----------
  async saveBuild(projectId: string, list: BuildList): Promise<string[]> {
    return this.db.transaction().execute(async (tx) => {
      const builtAt = new Date(list.builtAt);
      await addOrUpdate(tx, this.accent, "build", { id: randomUUID(), project_id: projectId, commit: list.commit, changed: list.changed, built_at: builtAt }, ["project_id", "commit"], {
        changed: list.changed,
        built_at: builtAt,
        updated_at: this.accent.now(),
      });
      const row = await tx.selectFrom("build").select("id").where("project_id", "=", projectId).where("commit", "=", list.commit).executeTakeFirstOrThrow();
      await tx.deleteFrom("build_file").where("build_id", "=", row.id).execute();
      // In slices, so a build of many thousand files stays under the database's limit on values.
      const slice = rowsAtOnce(this.accent, 4);
      for (let i = 0; i < list.files.length; i += slice) {
        await tx
          .insertInto("build_file")
          .values(list.files.slice(i, i + slice).map((f) => ({ build_id: row.id, file_code: f.code, file: f.file, piece_fingerprint: f.piece })))
          .execute();
      }
      const listed = [...new Set(list.files.map((f) => f.piece))];
      const stored = new Set<string>();
      for (let i = 0; i < listed.length; i += 1000) {
        const found = await tx.selectFrom("piece").select("fingerprint").where(inList("fingerprint", listed.slice(i, i + 1000))).execute();
        for (const f of found) stored.add(f.fingerprint);
      }
      return listed.filter((f) => !stored.has(f));
    });
  }

  async pieceListed(projectId: string, fingerprint: string): Promise<boolean> {
    const row = await this.db
      .selectFrom("build_file")
      .innerJoin("build", "build.id", "build_file.build_id")
      .select(sql<number>`1`.as("one"))
      .where("build.project_id", "=", projectId)
      .where("build_file.piece_fingerprint", "=", fingerprint)
      .limit(1)
      .executeTakeFirst();
    return Boolean(row);
  }

  async savePiece(fingerprint: string, data: Piece): Promise<boolean> {
    return addUnlessThere(this.db, this.accent, "piece", [{ fingerprint, file: data.file, elements: this.accent.json(data.elements), no_root: data.noRoot }], "fingerprint");
  }

  async buildsCompletedBy(projectId: string, fingerprint: string): Promise<string[]> {
    const rows = await this.db
      .selectFrom("build as b")
      .innerJoin("build_file as bf", "bf.build_id", "b.id")
      .select("b.commit")
      .distinct()
      .where("b.project_id", "=", projectId)
      .where("bf.piece_fingerprint", "=", fingerprint)
      .where(({ not, exists, selectFrom }) =>
        not(
          exists(
            selectFrom("build_file as x")
              .leftJoin("piece as p", "p.fingerprint", "x.piece_fingerprint")
              .select(sql<number>`1`.as("one"))
              .whereRef("x.build_id", "=", "b.id")
              .where("p.fingerprint", "is", null),
          ),
        ),
      )
      .execute();
    return rows.map((r) => r.commit);
  }

  async buildPieces(projectId: string, commit: string, codes: string[]): Promise<Map<string, PieceFile>> {
    const found = new Map<string, PieceFile>();
    if (codes.length === 0) return found;
    const rows = await this.db
      .selectFrom("build_file")
      .innerJoin("build", "build.id", "build_file.build_id")
      .innerJoin("piece", "piece.fingerprint", "build_file.piece_fingerprint")
      .select(["build_file.file_code as code", "build_file.file", "piece.elements"])
      .where("build.project_id", "=", projectId)
      .where("build.commit", "=", commit)
      .where(inList("build_file.file_code", codes))
      .execute();
    for (const r of rows) found.set(r.code, { file: r.file, elements: r.elements });
    return found;
  }

  async waitingComments(projectId: string, commit: string): Promise<WaitingComment[]> {
    return this.db
      .selectFrom("comment")
      .select(["id", "anchor"])
      .where("project_id", "=", projectId)
      .where("commit", "=", commit)
      .where(this.accent.jsonText("code_location", "source"), "=", "none")
      .execute();
  }

  async placeComment(commentId: string, location: CodeLocation): Promise<void> {
    // Only while its places are still unknown: a comment never loses places it already has. Its
    // files then find it too.
    await this.db.transaction().execute(async (tx) => {
      const placed = await tx
        .updateTable("comment")
        .set({ code_location: this.accent.json(location) })
        .where("id", "=", commentId)
        .where(this.accent.jsonText("code_location", "source"), "=", "none")
        .executeTakeFirst();
      if (changed(placed) > 0) await addWords(tx, this.accent, commentId, laterWords(filesOf(location).join(" ")));
    });
  }

  // ---------- Deploys (design.md 12.3, M3 step 8) ----------
  async environmentState(projectId: string, name: DeployedEnvironment): Promise<EnvironmentStanding> {
    const env = await this.db
      .selectFrom("environment")
      .select(["id", "live_commit", "live_since"])
      .where("project_id", "=", projectId)
      .where("name", "=", name)
      .executeTakeFirst();
    if (!env) return { liveCommit: null, liveSince: null, waitingFixes: [] };
    const fixes = await this.db
      .selectFrom("comment")
      .select("fix_commit")
      .distinct()
      .where("environment_id", "=", env.id)
      .where("status", "=", "fixed")
      .where("fix_commit", "is not", null)
      .limit(1000)
      .execute();
    return { liveCommit: env.live_commit, liveSince: env.live_since, waitingFixes: fixes.map((f) => f.fix_commit!) };
  }

  async recordDeploy(projectId: string, name: DeployedEnvironment, input: NewDeploy, actor: Actor): Promise<void> {
    await this.db.transaction().execute(async (tx) => {
      // Made the first time it is used, as when a comment is made on it.
      await addUnlessThere(tx, this.accent, "environment", [{ id: randomUUID(), project_id: projectId, name }], "id");
      await tx.updateTable("environment").set({ live_commit: input.commit, live_since: this.accent.now() }).where("project_id", "=", projectId).where("name", "=", name).execute();
      const env = await tx.selectFrom("environment").select("id").where("project_id", "=", projectId).where("name", "=", name).executeTakeFirstOrThrow();
      const made = { id: randomUUID() };
      await tx
        .insertInto("deploy")
        .values({ id: made.id, environment_id: env.id, commit: input.commit, previous_commit: input.previous, by_person_id: actor.personId, by_key_id: actor.keyId })
        .execute();
      // A commit keeps the first deploy that held it, so its comments say when it first went out.
      const included = [...new Set([input.commit, ...input.included])];
      const slice = rowsAtOnce(this.accent, 3);
      for (let i = 0; i < included.length; i += slice) {
        const rows = included.slice(i, i + slice).map((commit) => ({ environment_id: env.id, commit, deploy_id: made.id }));
        await addUnlessThere(tx, this.accent, "deployed_commit", rows, "commit", ["environment_id", "commit"]);
      }
    });
  }

  async makeLive(projectId: string, name: DeployedEnvironment): Promise<number[]> {
    return this.db.transaction().execute(async (tx) => {
      const ready = await tx
        .selectFrom("comment")
        .innerJoin("environment", "environment.id", "comment.environment_id")
        .innerJoin("deployed_commit", (join) => join.onRef("deployed_commit.environment_id", "=", "comment.environment_id").onRef("deployed_commit.commit", "=", "comment.fix_commit"))
        .select(["comment.id", "comment.number"])
        .where("comment.project_id", "=", projectId)
        .where("environment.name", "=", name)
        .where("comment.status", "=", "fixed")
        .orderBy("comment.number")
        .$if(this.accent.rowLocks, (qb) => qb.forUpdate("comment"))
        .execute();
      const live: number[] = [];
      for (const row of ready) if (await liveIfShipped(tx, this.accent, row.id)) live.push(row.number);
      return live;
    });
  }

  // ---------- Limits (design.md 9.5, M3 step 9) ----------
  async commentsSince(projectId: string, personId: string, since: Date): Promise<number> {
    const row = await this.db
      .selectFrom("comment")
      .select((eb) => eb.fn.countAll<number>().as("n"))
      .where("project_id", "=", projectId)
      .where("author_id", "=", personId)
      .where("created_at", ">=", since)
      .executeTakeFirstOrThrow();
    return Number(row.n);
  }

  async waitingAt(projectId: string, files: string[], most: number): Promise<{ comments: WaitingForFix[]; total: number }> {
    if (files.length === 0) return { comments: [], total: 0 };
    const leading = this.accent.jsonText("comment.code_location", "leading", "file");
    const drawn = this.accent.jsonText("comment.code_location", "drawn_at", "file");
    const inFiles = (place: typeof leading) => sql<SqlBool>`${place} in (${sql.join(files)})`;
    const base = this.db
      .selectFrom("comment")
      .where("comment.project_id", "=", projectId)
      .where("comment.status", "in", ["open", "in_progress", "reopened"])
      .where((eb) => eb.or([inFiles(leading), inFiles(drawn)]));
    const [rows, all] = await Promise.all([
      base
        .innerJoin("project", "project.id", "comment.project_id")
        .select(["project.key", "comment.number", "comment.status", "comment.title", "comment.plain_name", leading.as("leading"), drawn.as("drawn")])
        .orderBy("comment.number", "asc")
        .limit(most)
        .execute(),
      base.select((eb) => eb.fn.countAll<number>().as("n")).executeTakeFirstOrThrow(),
    ]);
    const asked = new Set(files);
    return {
      comments: rows.map((r) => ({
        number: formatNumber(r.key, r.number),
        status: r.status as WaitingForFix["status"],
        title: r.title,
        plain_name: r.plain_name,
        file: r.leading !== null && asked.has(r.leading) ? r.leading : r.drawn!,
      })),
      total: Number(all.n),
    };
  }

  async hasClientComment(projectId: string, clientId: string): Promise<boolean> {
    return (await this.idByClient(projectId, clientId)) !== null;
  }

  async spaceUsed(projectId: string): Promise<number> {
    const row = await this.db
      .selectFrom("picture")
      .innerJoin("comment", "comment.id", "picture.comment_id")
      .select((eb) => eb.fn.sum<number | null>("picture.bytes").as("bytes"))
      .where("comment.project_id", "=", projectId)
      .where("picture.removed_at", "is", null)
      .executeTakeFirst();
    // Images added to comments count too (D-156).
    const extras = await this.db
      .selectFrom("extra")
      .innerJoin("comment", "comment.id", "extra.comment_id")
      .select((eb) => eb.fn.sum<number | null>("extra.bytes").as("bytes"))
      .where("comment.project_id", "=", projectId)
      .executeTakeFirst();
    return Number(row?.bytes ?? 0) + Number(extras?.bytes ?? 0);
  }

  async leaveOutScreen(commentId: string): Promise<void> {
    await this.db.updateTable("comment").set({ screen_left_out: "no_space" }).where("id", "=", commentId).execute();
  }

  async expiredScreens(now: Date): Promise<{ id: string; storageKey: string }[]> {
    // Counted from when the fix was linked: the newest fix_linked line of the comment.
    const fixedAt = sql<Date>`(select max(event.created_at) from event where event.comment_id = comment.id and event.type = 'fix_linked')`;
    const rows = await this.db
      .selectFrom("picture")
      .innerJoin("comment", "comment.id", "picture.comment_id")
      .innerJoin("project", "project.id", "comment.project_id")
      .select(["picture.id", "picture.storage_key"])
      .where("picture.kind", "=", "screen")
      .where("picture.removed_at", "is", null)
      .where("project.fixed_pictures_keep_days", "is not", null)
      .where("comment.status", "in", ["fixed", "live", "accepted"])
      .where(fixedAt, "<", this.accent.daysBefore(now, "project.fixed_pictures_keep_days"))
      .limit(1000)
      .execute();
    return rows.map((r) => ({ id: r.id, storageKey: r.storage_key }));
  }

  async removePicture(id: string): Promise<void> {
    await this.db.updateTable("picture").set({ removed_at: this.accent.now() }).where("id", "=", id).where("removed_at", "is", null).execute();
  }

  close(): Promise<void> {
    return this.closeConnection();
  }

  private async memberRows(projectKey: string, personId: string | undefined): Promise<MemberRecord[]> {
    const rows = await this.db
      .selectFrom("membership")
      .innerJoin("project", "project.id", "membership.project_id")
      .innerJoin("person", "person.id", "membership.person_id")
      .innerJoin("role", "role.id", "membership.role_id")
      .select(["person.id as person_id", "person.name", "person.email", "membership.created_at as since", "role.id as role_id", "role.name as role_name", "role.key as role_key", "role.permissions"])
      .where("project.key", "=", projectKey)
      .where("person.disabled_at", "is", null)
      .$if(personId !== undefined, (qb) => qb.where("person.id", "=", personId!))
      .orderBy("person.name", "asc")
      .orderBy("person.email", "asc")
      .execute();
    return rows.map((r) => ({
      personId: r.person_id,
      name: r.name,
      email: r.email,
      since: r.since,
      role: { id: r.role_id, name: r.role_name, key: r.role_key, permissions: r.permissions as Permission[] },
    }));
  }

  private async projectKeyOfComment(commentId: string): Promise<string> {
    const row = await this.db.selectFrom("comment").innerJoin("project", "project.id", "comment.project_id").select("project.key").where("comment.id", "=", commentId).executeTakeFirstOrThrow();
    return row.key;
  }

  private async idByClient(projectId: string, clientId: string): Promise<string | null> {
    const row = await this.db.selectFrom("comment").select("id").where("project_id", "=", projectId).where("client_id", "=", clientId).executeTakeFirst();
    return row?.id ?? null;
  }

  private async byId(id: string): Promise<Comment | null> {
    const c = await this.db
      .selectFrom("comment")
      .innerJoin("project", "project.id", "comment.project_id")
      .innerJoin("person", "person.id", "comment.author_id")
      .innerJoin("environment", "environment.id", "comment.environment_id")
      .leftJoin("person as claimer", "claimer.id", "comment.claimed_by")
      .leftJoin("person as holder", "holder.id", "comment.passed_to")
      .selectAll("comment")
      .select([
        "project.key as project_key",
        this.shownName("person.name", "comment.author_key_id").as("author_name"),
        "environment.name as environment",
        this.shownName("claimer.name", "comment.claimed_key_id").as("claimer_name"),
        "holder.name as holder_name",
      ])
      .where("comment.id", "=", id)
      .executeTakeFirst();
    if (!c) return null;
    const all = await this.db.selectFrom("picture").selectAll().where("comment_id", "=", id).orderBy("kind", "asc").execute();
    const pictures = all.filter((p) => p.removed_at === null);
    const removed = all.some((p) => p.kind === "screen" && p.removed_at !== null);
    const extras = await this.db
      .selectFrom("extra")
      .innerJoin("person", "person.id", "extra.added_by")
      .selectAll("extra")
      .select(this.shownName("person.name", "extra.added_key_id").as("by_name"))
      .where("extra.comment_id", "=", id)
      .orderBy("extra.created_at", "asc")
      .orderBy("extra.id", "asc")
      .execute();
    const events = await this.db
      .selectFrom("event")
      .leftJoin("person", "person.id", "event.actor_person_id")
      .leftJoin("person as to_person", "to_person.id", "event.to_person_id")
      .selectAll("event")
      .select([this.shownName("person.name", "event.actor_key_id").as("by_name"), "to_person.name as to_name"])
      .where("event.comment_id", "=", id)
      .orderBy("event.seq", "asc")
      .execute();
    const thread = events.map(
      (e): ThreadEvent => ({
        type: e.type,
        by: e.by_name === null ? null : { name: e.by_name },
        text: e.text,
        from_status: e.from_status as ThreadEvent["from_status"],
        to_status: e.to_status as ThreadEvent["to_status"],
        commit: e.commit,
        to: e.to_name === null ? null : { name: e.to_name },
        at: e.created_at.toISOString(),
      }),
    );
    return {
      number: formatNumber(c.project_key, c.number),
      project: c.project_key,
      kind: c.kind,
      status: c.status,
      title: c.title,
      text: c.text,
      author: { name: c.author_name },
      environment: c.environment,
      commit: c.commit,
      changed: c.changed,
      page: { url: c.page_url, title: c.page_title, viewport: c.viewport, browser: c.browser },
      app_context: c.app_context,
      anchor: c.anchor,
      plain_name: c.plain_name,
      code_location: c.code_location,
      requests: c.requests,
      errors: c.errors,
      steps: c.steps,
      pictures: pictures.map((p): Picture => ({ id: p.id, kind: p.kind, width: p.width, height: p.height, bytes: p.bytes, mixed: p.mixed })),
      screen_left_out: removed ? "removed" : c.screen_left_out,
      claimed_by: c.claimer_name === null ? null : { name: c.claimer_name },
      passed_to: c.holder_name === null ? null : { name: c.holder_name },
      extras: extras.map((x): Extra => ({ id: x.id, kind: x.kind, url: x.url, label: x.label, width: x.width, height: x.height, by: { name: x.by_name }, at: x.created_at.toISOString() })),
      fix_commit: c.fix_commit,
      thread,
      created_at: c.created_at.toISOString(),
      updated_at: c.updated_at.toISOString(),
    };
  }
}

// The six default roles (access/permissions.ts) for a project that has none.
async function addDefaultRoles(tx: Tx, accent: Accent, projectId: string): Promise<void> {
  const roles = DEFAULT_ROLES.map((r) => ({ id: randomUUID(), project_id: projectId, key: r.key, name: r.name, permissions: [...r.permissions] }));
  await addUnlessThere(tx, accent, "role", roles, "id", ["project_id", "name"]);
}

// A fixed comment whose fix commit is deployed where it was made becomes live, with a thread line
// naming the deploy that first held the commit (12.3). Called inside the comment's own transaction.
async function liveIfShipped(tx: Tx, accent: Accent, commentId: string): Promise<boolean> {
  const shipped = await tx
    .selectFrom("comment")
    .innerJoin("deployed_commit", (join) => join.onRef("deployed_commit.environment_id", "=", "comment.environment_id").onRef("deployed_commit.commit", "=", "comment.fix_commit"))
    .innerJoin("deploy", "deploy.id", "deployed_commit.deploy_id")
    .select("deploy.commit as deployed")
    .where("comment.id", "=", commentId)
    .where("comment.status", "=", "fixed")
    .executeTakeFirst();
  if (!shipped) return false;
  await tx.updateTable("comment").set({ status: "live", updated_at: accent.now() }).where("id", "=", commentId).execute();
  await addEvent(tx, accent, { comment_id: commentId, type: "fix_live", from_status: "fixed", to_status: "live", commit: shipped.deployed });
  return true;
}

// Adds a line to a comment's thread in the next place after its last one, and the thread is read in
// that order (D-129). Time alone left lines written in one transaction in any order: they can carry
// the same time, and on Postgres always do, as "now" there is when the transaction began. Called only
// while the transaction holds the comment's row (it changed or locked it first, or made it), so two
// writers never take the same place; the unique rule on (comment_id, seq) refuses one that would.
async function addEvent(tx: Tx, accent: Accent, line: Omit<Insertable<EventTable>, "seq">): Promise<void> {
  const last = await tx.selectFrom("event").select((eb) => eb.fn.max("seq").as("seq")).where("comment_id", "=", line.comment_id).executeTakeFirst();
  await tx.insertInto("event").values({ ...line, seq: Number(last?.seq ?? 0) + 1 }).execute();
  // What the line says finds the comment too (a reply, an answer, a reason, a fix's note).
  if (line.text) await addWords(tx, accent, line.comment_id, laterWords(line.text));
}

// Adds words to a comment's index (D-151), those it has not got yet; a word it has keeps its weight.
// `fresh`: the comment was just made, with no words yet, inside this transaction.
async function addWords(tx: Tx, accent: Accent, commentId: string, words: WeightedWord[], fresh?: { projectId: string }): Promise<void> {
  if (words.length === 0) return;
  let projectId = fresh?.projectId;
  let missing = words;
  if (!fresh) {
    const comment = await tx.selectFrom("comment").select("project_id").where("id", "=", commentId).executeTakeFirst();
    if (!comment) return;
    projectId = comment.project_id;
    const have = new Set((await tx.selectFrom("comment_word").select("word").where("comment_id", "=", commentId).execute()).map((r) => r.word));
    missing = words.filter((w) => !have.has(w.word));
  }
  const rows = missing.map((w) => ({ comment_id: commentId, project_id: projectId!, word: w.word, weight: w.weight }));
  const slice = rowsAtOnce(accent, 4);
  for (let i = 0; i < rows.length; i += slice) await addUnlessThere(tx, accent, "comment_word", rows.slice(i, i + slice), "weight", ["comment_id", "word"]);
}

// Which limits a settings change alters, named for the record of changes.
function limitsChanged(was: ProjectRow, limits: ProjectLimits | undefined): (string | null)[] {
  if (!limits) return [];
  return [
    was.comments_per_day === limits.comments_per_day ? null : "comments a day",
    was.comment_max_chars === limits.comment_max_chars ? null : "comment length",
    was.space_limit_bytes === limits.space_limit_bytes ? null : "space",
    was.fixed_pictures_keep_days === limits.fixed_pictures_keep_days ? null : "days pictures are kept",
    (was.passes_most ?? null) === limits.passes_most ? null : "most passes",
    was.extras_most === limits.extras_most ? null : "most extras",
  ];
}

// Adds an entry to the record of changes, inside the change's own transaction: a change is never
// made without its entry, nor recorded without being made.
async function record(tx: Tx, entry: NewChange): Promise<void> {
  await tx.insertInto("change_record").values(entry).execute();
}

// Rolls back a password reset whose person was turned off after the link was made.
class ResetRefused extends Error {}
