// The store on MongoDB (design.md 9.2, 10, D-076, D-133): the first store outside the SQL family,
// passing the same store suite (D-124). It keeps what the SQL store keeps, in one collection per SQL
// table with the same field names (db/mongo.ts), and does what the SQL store does, in the same
// steps and with the same answers; where they differ, it is said where it happens:
//
// - Holding. Where SQL locks a row until its transaction ends, this store writes a new `held_by`
//   into the document (`hold`). A second change that writes the same document is turned away and
//   runs again from the start (inTransaction), so it reads what the first one left.
// - Foreign keys. MongoDB has none, so what they did is done here: deleting a project deletes all it
//   holds; a role still given to someone, or to a working key, is not deleted; a turned-off key keeps
//   only its role's name. Every change that gives a role holds the role, as deleting it does.
// - Numbering. The record of changes is numbered from a counter document; a thread's lines from a
//   count kept on their comment, raised by each new line, which also holds the comment.
// - Time. Times are this server's clock, as the store alone writes them.
import { randomUUID } from "node:crypto";
import { KEYS_PER_PERSON, PERMISSIONS, appearanceOut, pageGroupOf, type Appearance, type Change, type CodeLocation, type Comment, type CommentFacets, type CommentKind, type CommentStatus, type CommentSummary, type DeployedEnvironment, type EnvironmentName, type Extra, type PageName, type PageOf, type Permission, type Picture, type Pin, type Pins, type Piece, type ProjectCard, type ProjectLimits, type ThreadEvent, type WaitingForFix } from "@pinpointjs/shared";
import { DEFAULT_COMMENT_MAX_CHARS, DEFAULT_COMMENTS_PER_DAY, DEFAULT_EXTRAS_MOST, DEFAULT_SPACE_LIMIT_BYTES } from "@pinpointjs/shared/limits";
import type { Selectable } from "kysely";
import type { ClientSession, Collection, Db, Filter, MongoClient, WithId } from "mongodb";
import { DEFAULT_ROLES } from "../access/permissions";
import { passTargetsOf } from "./pass-targets";
import { formatNumber, parseNumber } from "../comment/comment-number";
import { takenFrom, type CommitPlan, type CommitState, type Move } from "../comment/status-rules";
import { brokenUnique, inTransaction, type Work } from "../db/mongo";
import type {
  AccessKeyTable,
  BuildFileTable,
  BuildTable,
  ChangeRecordTable,
  CommentTable,
  DeployTable,
  CommentWordTable,
  DeployedCommitTable,
  EnvironmentTable,
  EventTable,
  ExtraTable,
  InviteTable,
  MembershipTable,
  PasswordResetTable,
  PersonTable,
  PictureTable,
  PieceTable,
  ProjectTable,
  RoleTable,
  SessionTable,
  WidgetTokenTable,
} from "../db/tables";
import { commentWords, filesOf, laterWords, type WeightedWord } from "../search/search-index";
import { checkMongo } from "./mongo-check";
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
  type FacetName,
  FOR_ME_OPEN,
  FOR_ME_TO_CHECK,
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
  type ExtraFile,
  type ExtraRefused,
  type NewExtraImage,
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

// A SQL row as a document: its id is `_id`. `held_by` is the last change that held it.
type Doc<T> = Omit<Selectable<T>, "id"> & { _id: string; held_by?: string };
type ProjectDoc = Doc<ProjectTable>;
type EnvironmentDoc = Doc<EnvironmentTable>;
// Appearance (D-180) is missing on people kept before it: read as the defaults.
type PersonDoc = Omit<Doc<PersonTable>, "theme" | "accent" | "tint"> & { theme?: string | null; accent?: string | null; tint?: boolean };
type SessionDoc = Doc<SessionTable>;
type ResetDoc = Doc<PasswordResetTable>;
type RoleDoc = Doc<RoleTable>;
type MembershipDoc = Doc<MembershipTable>;
type KeyDoc = Doc<AccessKeyTable>;
type InviteDoc = Doc<InviteTable>;
type WidgetTokenDoc = Doc<WidgetTokenTable>;
type BuildDoc = Doc<BuildTable>;
type DeployDoc = Doc<DeployTable>;
type EventDoc = Doc<EventTable>;
// What a person or an app wrote is kept as JSON text (db/mongo.ts); `events` counts the thread's lines.
type CommentText = "viewport" | "app_context" | "anchor" | "requests" | "errors" | "steps";
type CommentDoc = Omit<Doc<CommentTable>, CommentText> & Record<CommentText, string> & { events: number };
// Pictures and build files also carry their project, for the reads that SQL made through a join.
type PictureDoc = Doc<PictureTable> & { project_id: string };
type ExtraDoc = Doc<ExtraTable> & { project_id: string };
type PieceDoc = Omit<Selectable<PieceTable>, "fingerprint" | "elements"> & { _id: string; elements: string };
type BuildFileDoc = Selectable<BuildFileTable> & { project_id: string };
type DeployedCommitDoc = Selectable<DeployedCommitTable>;
type CommentWordDoc = CommentWordTable & { _id: string };
type ChangeDoc = Omit<Selectable<ChangeRecordTable>, "seq"> & { _id: number };
type NewChange = Omit<ChangeDoc, "_id" | "created_at" | "project_id" | "about_person_id" | "role" | "before" | "note"> & Partial<Pick<ChangeDoc, "project_id" | "about_person_id" | "role" | "before" | "note">>;
type MetaDoc = { _id: string; n?: number; held_by?: string };

type Collections = {
  meta: Collection<MetaDoc>;
  project: Collection<ProjectDoc>;
  environment: Collection<EnvironmentDoc>;
  person: Collection<PersonDoc>;
  session: Collection<SessionDoc>;
  password_reset: Collection<ResetDoc>;
  role: Collection<RoleDoc>;
  membership: Collection<MembershipDoc>;
  access_key: Collection<KeyDoc>;
  comment: Collection<CommentDoc>;
  event: Collection<EventDoc>;
  picture: Collection<PictureDoc>;
  extra: Collection<ExtraDoc>;
  change_record: Collection<ChangeDoc>;
  invite: Collection<InviteDoc>;
  widget_token: Collection<WidgetTokenDoc>;
  build: Collection<BuildDoc>;
  piece: Collection<PieceDoc>;
  build_file: Collection<BuildFileDoc>;
  deploy: Collection<DeployDoc>;
  deployed_commit: Collection<DeployedCommitDoc>;
  comment_word: Collection<CommentWordDoc>;
};

const now = () => new Date();
const minuteAgo = () => new Date(Date.now() - 60_000);
const isId = (text: string) => /^[0-9a-f-]{36}$/i.test(text);
// The order SQL's byte-for-byte text sorts in.
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
// Text matched from its start, every sign in it taken as itself.
const startingWith = (start: string) => new RegExp(`^${start.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);

// "Ada's agent" from the person's whole name, when the work was done through a key (11.6).
function shownName(name: string | null, keyId: string | null): string | null {
  if (name === null) return null;
  return keyId === null ? name : `${name.split(" ")[0]}'s agent`;
}

function accountOut(p: PersonDoc): AccountRecord {
  return { id: p._id, email: p.email, name: p.name, owner: p.owner, passwordHash: p.password_hash, disabled: p.disabled_at !== null };
}

function projectRecord(p: ProjectDoc): ProjectRecord {
  return {
    id: p._id,
    key: p.key,
    name: p.name,
    comment_max_chars: p.comment_max_chars,
    shared_folders: p.shared_folders,
    allowedOrigins: p.allowed_origins,
    pageNames: p.page_names ?? [], // none on a project made before page names (D-150)
    limits: {
      comments_per_day: p.comments_per_day,
      comment_max_chars: p.comment_max_chars,
      space_limit_bytes: p.space_limit_bytes,
      fixed_pictures_keep_days: p.fixed_pictures_keep_days,
      passes_most: p.passes_most ?? null, // none on a project made before passing on (D-155)
      extras_most: p.extras_most ?? DEFAULT_EXTRAS_MOST, // the start on a project made before extras (D-156)
    },
  };
}

function pictureOut(p: PictureDoc, projectKey: string): PictureRecord {
  return { projectKey, id: p._id, kind: p.kind, width: p.width, height: p.height, bytes: p.bytes, mixed: p.mixed, storageKey: p.storage_key, commentId: p.comment_id };
}

function keyOut(k: KeyDoc, person: PersonDoc): KeyRecord {
  return {
    id: k._id,
    name: k.name,
    hint: k.hint,
    role: k.role_name,
    person: { id: person._id, name: person.name, email: person.email },
    madeAt: k.created_at,
    lastUsedAt: k.last_used_at,
    endsAt: k.ends_at,
    turnedOffAt: k.turned_off_at,
  };
}

// A key that works now: not turned off, and not past its end date.
const keyWorks = (): Filter<KeyDoc> => ({ turned_off_at: null, $or: [{ ends_at: null }, { ends_at: { $gt: now() } }] });
const works = (k: KeyDoc) => k.turned_off_at === null && (k.ends_at === null || k.ends_at > now());

// The cursors are the SQL store's: the place of the last change, the number of the last comment.
function fromChangeCursor(cursor: string | undefined): number | null {
  if (cursor === undefined) return null;
  const m = /^c([1-9][0-9]{0,15})$/.exec(cursor);
  if (!m) throw new BadCursor();
  return Number(m[1]);
}
function fromCursor(cursor: string | undefined): number | null {
  if (cursor === undefined) return null;
  const m = /^n([1-9][0-9]{0,9})$/.exec(cursor);
  if (!m) throw new BadCursor();
  return Number(m[1]);
}

// Many values asked at once go in slices of this many.
const SLICE = 1000;
// Comments grouped again at a time when page names change (D-150).
const REGROUP_SLICE = 500;
function slices<T>(all: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < all.length; i += SLICE) out.push(all.slice(i, i + SLICE));
  return out;
}

export class MongoStore implements Store {
  private readonly c: Collections;

  constructor(
    private readonly client: MongoClient,
    private readonly db: Db,
    private readonly closeConnection: () => Promise<void> = async () => {},
  ) {
    const get = <T extends keyof Collections>(name: T) => db.collection(name) as Collections[T];
    this.c = {
      meta: get("meta"),
      project: get("project"),
      environment: get("environment"),
      person: get("person"),
      session: get("session"),
      password_reset: get("password_reset"),
      role: get("role"),
      membership: get("membership"),
      access_key: get("access_key"),
      comment: get("comment"),
      event: get("event"),
      picture: get("picture"),
      extra: get("extra"),
      change_record: get("change_record"),
      invite: get("invite"),
      widget_token: get("widget_token"),
      build: get("build"),
      piece: get("piece"),
      build_file: get("build_file"),
      deploy: get("deploy"),
      deployed_commit: get("deployed_commit"),
      comment_word: get("comment_word"),
    };
  }

  checkDatabase(): Promise<DatabaseCheck> {
    return checkMongo(this.client, this.db);
  }

  private tx<T>(work: Work<T>): Promise<T> {
    return inTransaction(this.client, work);
  }

  // Holds the document until the transaction ends, as "select ... for update" holds a row, and
  // answers it as it is now; null when no document fits.
  private hold<T extends { _id: unknown; held_by?: string }>(collection: Collection<T>, filter: Filter<T>, s: ClientSession, call: string): Promise<T | null> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- held_by is a field of every collection held
    return collection.findOneAndUpdate(filter, { $set: { held_by: call } } as any, { session: s, returnDocument: "after" }) as Promise<T | null>;
  }

  // Adds an entry to the record of changes, inside the change's own transaction (sql-store.ts record).
  private async record(s: ClientSession, entry: NewChange): Promise<void> {
    const counted = await this.c.meta.findOneAndUpdate({ _id: "change_record" }, { $inc: { n: 1 } }, { session: s, returnDocument: "after" });
    if (!counted?.n) throw new Error("Pinpoint: the record of changes has no counter; the database was not set up.");
    await this.c.change_record.insertOne(
      { _id: counted.n, project_id: null, about_person_id: null, role: null, before: null, note: null, ...entry, created_at: now() },
      { session: s },
    );
  }

  // Adds a line to a comment's thread in the next place after its last one, and holds the comment.
  private async addEvent(s: ClientSession, line: Omit<EventDoc, "_id" | "seq" | "created_at" | "actor_person_id" | "actor_key_id" | "text" | "from_status" | "to_status" | "commit" | "to_person_id"> & Partial<EventDoc>, touch = false): Promise<void> {
    const raised = await this.c.comment.findOneAndUpdate(
      { _id: line.comment_id },
      { $inc: { events: 1 }, ...(touch ? { $set: { updated_at: now() } } : {}) },
      { session: s, returnDocument: "after", projection: { events: 1, project_id: 1 } },
    );
    if (!raised) throw new Error(`Pinpoint: comment ${line.comment_id} vanished while its thread was written.`);
    await this.c.event.insertOne(
      { _id: randomUUID(), actor_person_id: null, actor_key_id: null, text: null, from_status: null, to_status: null, commit: null, to_person_id: null, ...line, seq: raised.events, created_at: now() },
      { session: s },
    );
    // What the line says finds the comment too (a reply, an answer, a reason, a fix's note).
    if (line.text) await this.addWords(s, line.comment_id, raised.project_id, laterWords(line.text), false);
  }

  // Adds words to a comment's index (D-151), those it has not got yet; a word it has keeps its weight.
  private async addWords(s: ClientSession | undefined, commentId: string, projectId: string, words: WeightedWord[], fresh: boolean): Promise<void> {
    let missing = words;
    if (!fresh && words.length > 0) {
      const have = new Set((await this.c.comment_word.find({ comment_id: commentId }, { session: s, projection: { word: 1 } }).toArray()).map((w) => w.word));
      missing = words.filter((w) => !have.has(w.word));
    }
    if (missing.length === 0) return;
    const rows = missing.map((w) => ({ _id: randomUUID(), comment_id: commentId, project_id: projectId, word: w.word, weight: w.weight }));
    try {
      await this.c.comment_word.insertMany(rows, { session: s, ordered: false });
    } catch (error) {
      // Added by another change at the same moment: kept as it is (outside a transaction only).
      if (s !== undefined || brokenUnique(error) === null) throw error;
    }
  }

  private projectKeyOf(projectId: string, s?: ClientSession) {
    return this.c.project.findOne({ _id: projectId }, { session: s, projection: { key: 1 } }).then((p) => p?.key ?? null);
  }

  private async peopleById(ids: (string | null)[]): Promise<Map<string, PersonDoc>> {
    const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
    const found = new Map<string, PersonDoc>();
    for (const slice of slices(wanted)) for (const p of await this.c.person.find({ _id: { $in: slice } }).toArray()) found.set(p._id, p);
    return found;
  }

  // ---------- Projects and people ----------

  async saveProject(input: NewProject): Promise<ProjectRecord> {
    return this.tx(async (s, call) => {
      // Held as it is written, so two saves at once are made one after the other.
      const row = await this.c.project.findOneAndUpdate(
        { key: input.key },
        {
          $set: { name: input.name, allowed_origins: input.allowedOrigins, shared_folders: input.sharedFolders, held_by: call },
          $setOnInsert: { _id: randomUUID(), ...newProjectDefaults(), ...(input.commentMaxChars ? { comment_max_chars: input.commentMaxChars } : {}) },
        },
        { session: s, upsert: true, returnDocument: "after" },
      );
      if (!row) throw new Error(`Pinpoint: project ${input.key} was not saved.`);
      // A project with no roles gets the default ones: a new project, or one made before roles.
      const some = await this.c.role.findOne({ project_id: row._id }, { session: s, projection: { _id: 1 } });
      if (!some) await this.addDefaultRoles(s, row._id);
      return projectRecord(row);
    });
  }

  async findProject(key: string): Promise<ProjectRecord | null> {
    const row = await this.c.project.findOne({ key });
    return row ? projectRecord(row) : null;
  }

  async allowedOrigins(): Promise<string[]> {
    const rows = await this.c.project.find({}, { projection: { allowed_origins: 1 } }).toArray();
    return [...new Set(rows.flatMap((row) => row.allowed_origins))];
  }

  async savePerson(email: string, name: string): Promise<PersonRecord> {
    const row = await this.c.person.findOneAndUpdate(
      { email },
      { $set: { name }, $setOnInsert: { _id: randomUUID(), password_hash: null, owner: false, created_at: now(), disabled_at: null } },
      { upsert: true, returnDocument: "after" },
    );
    return { id: row!._id, email: row!.email, name: row!.name };
  }

  async findAccount(email: string): Promise<AccountRecord | null> {
    const row = await this.c.person.findOne({ email });
    return row ? accountOut(row) : null;
  }

  async appearanceOf(personId: string): Promise<Appearance> {
    return appearanceOut(await this.c.person.findOne({ _id: personId }, { projection: { theme: 1, accent: 1, tint: 1 } }));
  }

  async saveAppearance(personId: string, appearance: Appearance): Promise<void> {
    await this.c.person.updateOne({ _id: personId }, { $set: { theme: appearance.theme === "computer" ? null : appearance.theme, accent: appearance.accent, tint: appearance.tint === true } });
  }

  async hasOwner(): Promise<boolean> {
    return (await this.c.person.findOne({ owner: true }, { projection: { _id: 1 } })) !== null;
  }

  async createFirstOwner({ email, name, passwordHash }: NewOwner): Promise<FirstOwnerResult> {
    return this.tx(async (s, call) => {
      // One setup at a time: the setup's own document is held, so a second runs after the first and
      // sees its Owner.
      await this.hold(this.c.meta, { _id: "first_owner" }, s, call);
      if (await this.c.person.findOne({ owner: true }, { session: s, projection: { _id: 1 } })) return { refused: "owner_exists" as const };
      const existing = await this.c.person.findOne({ email }, { session: s });
      // Local mode's people (no password) may become the Owner; someone who can sign in already is
      // not taken over.
      if (existing?.password_hash) return { refused: "email_taken" as const };
      const id = existing?._id ?? randomUUID();
      if (existing) await this.c.person.updateOne({ _id: id }, { $set: { name, password_hash: passwordHash, owner: true } }, { session: s });
      else await this.c.person.insertOne({ _id: id, email, name, password_hash: passwordHash, owner: true, created_at: now(), disabled_at: null }, { session: s });
      const row = (await this.c.person.findOne({ _id: id }, { session: s }))!;
      await this.record(s, { what: "first_owner", by_person_id: row._id, about_person_id: row._id });
      return { person: accountOut(row) };
    });
  }

  async makeOwner(email: string, by: string | null): Promise<boolean> {
    return this.tx(async (s) => {
      const made = await this.c.person.findOneAndUpdate({ email }, { $set: { owner: true } }, { session: s });
      if (!made) return false;
      await this.record(s, { what: "made_owner", by_person_id: by, about_person_id: made._id });
      return true;
    });
  }

  async createSession(personId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    await this.c.session.insertOne({ _id: randomUUID(), person_id: personId, token_hash: tokenHash, created_at: now(), expires_at: expiresAt });
  }

  async findSession(tokenHash: string): Promise<AccountRecord | null> {
    const session = await this.c.session.findOne({ token_hash: tokenHash, expires_at: { $gt: now() } });
    if (!session) return null;
    const person = await this.c.person.findOne({ _id: session.person_id, disabled_at: null });
    return person ? accountOut(person) : null;
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.c.session.deleteOne({ token_hash: tokenHash });
  }

  async createPasswordReset(personId: string, tokenHash: string, expiresAt: Date, by: string | null): Promise<void> {
    await this.tx(async (s) => {
      await this.c.password_reset.insertOne({ _id: randomUUID(), person_id: personId, token_hash: tokenHash, created_at: now(), expires_at: expiresAt, used_at: null }, { session: s });
      await this.record(s, { what: "password_link", by_person_id: by, about_person_id: personId });
    });
  }

  async findPasswordReset(tokenHash: string): Promise<AccountRecord | null> {
    const reset = await this.c.password_reset.findOne({ token_hash: tokenHash, used_at: null, expires_at: { $gt: now() } });
    if (!reset) return null;
    const person = await this.c.person.findOne({ _id: reset.person_id, disabled_at: null });
    return person ? accountOut(person) : null;
  }

  async usePasswordReset(tokenHash: string, passwordHash: string): Promise<boolean> {
    return this.tx(async (s, call) => {
      // Used up in the same step that checks it, so a link used twice at once works once.
      const used = await this.c.password_reset.findOneAndUpdate({ token_hash: tokenHash, used_at: null, expires_at: { $gt: now() } }, { $set: { used_at: now() } }, { session: s });
      if (!used) return false;
      const who = await this.hold(this.c.person, { _id: used.person_id, disabled_at: null }, s, call);
      if (!who) throw new ResetRefused();
      await this.c.person.updateOne({ _id: who._id }, { $set: { password_hash: passwordHash } }, { session: s });
      await this.c.session.deleteMany({ person_id: who._id }, { session: s });
      // A new password signs them out everywhere, the widget on every app included (11.2).
      await this.c.widget_token.updateMany({ person_id: who._id, ended_at: null }, { $set: { ended_at: now() } }, { session: s });
      return true;
    }).catch((error: unknown) => {
      if (error instanceof ResetRefused) return false;
      throw error;
    });
  }

  // What waits on a person (D-175, FOR_ME_OPEN), for the list's filter and the home's cards: the
  // comments tagging them are read first, by the person (event_to_person).
  private async forMe(me: string): Promise<Filter<CommentDoc>> {
    const tagging = await this.c.event.distinct("comment_id", { to_person_id: me, type: "tagged" });
    return {
      $or: [
        { status: { $in: [...FOR_ME_OPEN] }, $or: [{ passed_to: me }, { _id: { $in: tagging } }] },
        { status: "reopened", claimed_by: me },
        { status: { $in: [...FOR_ME_TO_CHECK] }, author_id: me },
      ],
    };
  }

  async projectCards(viewer: Viewer): Promise<ProjectCard[]> {
    // The viewer's own role on each project: one at most.
    const memberships = await this.c.membership.find({ person_id: viewer.personId }).toArray();
    const roles = new Map((await this.c.role.find({ _id: { $in: memberships.map((m) => m.role_id) } }).toArray()).map((r) => [r._id, r]));
    const roleOn = new Map(memberships.map((m) => [m.project_id, roles.get(m.role_id) ?? null]));
    const projects = (await this.c.project.find(viewer.owner ? {} : { _id: { $in: [...roleOn.keys()] } }).toArray()).filter((p) => viewer.owner || roleOn.get(p._id)?.permissions.includes("view"));
    const counted = await this.c.comment
      .aggregate<{ _id: string; comments: number; waiting: number; in_progress: number; fixed: number; done: number; last: Date | null }>([
        { $match: { project_id: { $in: projects.map((p) => p._id) } } },
        {
          $group: {
            _id: "$project_id",
            comments: { $sum: 1 },
            waiting: { $sum: { $cond: [{ $in: ["$status", ["open", "reopened"]] }, 1, 0] } },
            in_progress: { $sum: { $cond: [{ $in: ["$status", ["in_progress"]] }, 1, 0] } },
            fixed: { $sum: { $cond: [{ $in: ["$status", ["fixed", "live"]] }, 1, 0] } },
            done: { $sum: { $cond: [{ $in: ["$status", ["accepted", "answered", "wont_do"]] }, 1, 0] } },
            last: { $max: "$created_at" },
          },
        },
      ])
      .toArray();
    const counts = new Map(counted.map((c) => [c._id, c]));
    // What waits on the viewer in each (D-175).
    const forMe = new Map(
      (
        await this.c.comment
          .aggregate<{ _id: string; n: number }>([{ $match: { $and: [{ project_id: { $in: projects.map((p) => p._id) } }, await this.forMe(viewer.personId)] } }, { $group: { _id: "$project_id", n: { $sum: 1 } } }])
          .toArray()
      ).map((r) => [r._id, r.n]),
    );
    return projects
      .sort((a, b) => byText(a.name, b.name))
      .map((p) => {
        const c = counts.get(p._id);
        const role = roleOn.get(p._id) ?? null;
        return {
          key: p.key,
          name: p.name,
          comments: c?.comments ?? 0,
          for_me: forMe.get(p._id) ?? 0,
          waiting: c?.waiting ?? 0,
          in_progress: c?.in_progress ?? 0,
          fixed: c?.fixed ?? 0,
          done: c?.done ?? 0,
          last_comment_at: c?.last ? c.last.toISOString() : null,
          role: viewer.owner ? "Owner" : role!.name,
          permissions: viewer.owner ? [...PERMISSIONS] : (role!.permissions as Permission[]),
          app_address: p.allowed_origins[0] ?? "",
        };
      });
  }

  // ---------- Roles ----------

  async memberAccess(personId: string, projectKey: string): Promise<MemberAccess | null> {
    const project = await this.c.project.findOne({ key: projectKey }, { projection: { _id: 1 } });
    if (!project) return null;
    const membership = await this.c.membership.findOne({ project_id: project._id, person_id: personId });
    if (!membership) return null;
    const role = await this.c.role.findOne({ _id: membership.role_id });
    return role ? { role: role.name, permissions: role.permissions as Permission[] } : null;
  }

  async giveRole({ projectKey, personId, roleName, by }: GiveRole): Promise<GiveRoleResult> {
    return this.tx(async (s, call) => {
      const found = await this.c.project.findOne({ key: projectKey }, { session: s, projection: { _id: 1 } });
      if (!found) return "no_project" as const;
      // Held, as deleting it holds it: a role is never given while it is deleted.
      const given = await this.hold(this.c.role, { project_id: found._id, name: roleName }, s, call);
      if (!given) return "no_role" as const;
      // They are on the project already: their membership is held until this ends, so two changes
      // at once are made one after the other and both recorded.
      const had = await this.hold(this.c.membership, { project_id: found._id, person_id: personId }, s, call);
      if (!had) {
        await this.c.membership.insertOne({ _id: randomUUID(), project_id: found._id, person_id: personId, role_id: given._id, created_at: now() }, { session: s });
        await this.record(s, { what: "role_given", project_id: found._id, by_person_id: by, about_person_id: personId, role: given.name });
        return "given" as const;
      }
      if (had.role_id === given._id) return "same" as const;
      const before = await this.c.role.findOne({ _id: had.role_id }, { session: s, projection: { name: 1 } });
      await this.c.membership.updateOne({ _id: had._id }, { $set: { role_id: given._id } }, { session: s });
      await this.record(s, { what: "role_changed", project_id: found._id, by_person_id: by, about_person_id: personId, role: given.name, before: before?.name ?? null });
      return "changed" as const;
    });
  }

  async removeMember(projectKey: string, personId: string, by: string | null): Promise<boolean> {
    return this.tx(async (s) => {
      const found = await this.c.project.findOne({ key: projectKey }, { session: s, projection: { _id: 1 } });
      if (!found) return false;
      const gone = await this.c.membership.findOneAndDelete({ project_id: found._id, person_id: personId }, { session: s });
      if (!gone) return false;
      // Their keys stop with them (11.6, limit 2), and stay off if they are invited back.
      await this.c.access_key.updateMany({ project_id: found._id, person_id: personId, turned_off_at: null }, { $set: { turned_off_at: now(), turned_off_by: by } }, { session: s });
      // So is the widget on the app's pages (11.2): they sign in again if they come back.
      await this.c.widget_token.updateMany({ project_id: found._id, person_id: personId, ended_at: null }, { $set: { ended_at: now() } }, { session: s });
      const had = await this.c.role.findOne({ _id: gone.role_id }, { session: s, projection: { name: 1 } });
      await this.record(s, { what: "removed", project_id: found._id, by_person_id: by, about_person_id: personId, role: had?.name ?? null });
      return true;
    });
  }

  async listChanges(projectKey: string | null, page: { limit: number; next?: string | undefined }): Promise<ChangePage> {
    const before = fromChangeCursor(page.next);
    let projectId: string | null = null;
    if (projectKey !== null) {
      const project = await this.c.project.findOne({ key: projectKey }, { projection: { _id: 1 } });
      if (!project) return { items: [], next: null };
      projectId = project._id;
    }
    const rows = await this.c.change_record
      .find({ project_id: projectId, ...(before !== null ? { _id: { $lt: before } } : {}) })
      .sort({ _id: -1 })
      .limit(page.limit + 1)
      .toArray();
    const shown = rows.slice(0, page.limit);
    const people = await this.peopleById(shown.flatMap((r) => [r.by_person_id, r.about_person_id]));
    const items = shown.map((row): Change => {
      const by = row.by_person_id === null ? undefined : people.get(row.by_person_id);
      const about = row.about_person_id === null ? undefined : people.get(row.about_person_id);
      return {
        what: row.what,
        by: by ? { name: by.name } : null,
        about: about ? { name: about.name, email: about.email } : null,
        project: projectKey,
        role: row.role,
        before: row.before,
        note: row.note,
        at: row.created_at.toISOString(),
      };
    });
    const last = rows[page.limit - 1];
    return { items, next: rows.length > page.limit && last ? `c${last._id}` : null };
  }

  async ownerCount(): Promise<number> {
    return this.c.person.countDocuments({ owner: true, disabled_at: null });
  }

  async createProject(input: NewTeamProject): Promise<ProjectRecord | "key_taken"> {
    return this.tx(async (s) => {
      if (await this.c.project.findOne({ key: input.key }, { session: s, projection: { _id: 1 } })) return "key_taken" as const;
      const row: ProjectDoc = { _id: randomUUID(), key: input.key, name: input.name, ...newProjectDefaults(), allowed_origins: input.allowedOrigins, shared_folders: input.sharedFolders };
      // Another project made with the key at this moment turns this one away; it then runs again
      // and finds the key taken.
      await this.c.project.insertOne(row, { session: s });
      await this.addDefaultRoles(s, row._id);
      const admin = (await this.c.role.findOne({ project_id: row._id, key: "admin" }, { session: s }))!;
      await this.c.membership.insertOne({ _id: randomUUID(), project_id: row._id, person_id: input.by, role_id: admin._id, created_at: now() }, { session: s });
      await this.record(s, { what: "project_made", project_id: row._id, by_person_id: input.by });
      await this.record(s, { what: "role_given", project_id: row._id, by_person_id: input.by, about_person_id: input.by, role: admin.name });
      return projectRecord(row);
    });
  }

  async projectRoles(projectKey: string): Promise<RoleWithCount[]> {
    const project = await this.c.project.findOne({ key: projectKey }, { projection: { _id: 1 } });
    if (!project) return [];
    const roles = await this.c.role.find({ project_id: project._id }).toArray();
    const ids = roles.map((r) => r._id);
    const people = await this.countBy(this.c.membership, { role_id: { $in: ids } }, "role_id");
    const keys = await this.countBy(this.c.access_key, { role_id: { $in: ids }, ...keyWorks() }, "role_id");
    return roles
      .sort((a, b) => b.permissions.length - a.permissions.length || byText(a.name, b.name))
      .map((r) => ({ id: r._id, name: r.name, key: r.key, permissions: r.permissions as Permission[], people: people.get(r._id) ?? 0, keys: keys.get(r._id) ?? 0 }));
  }

  private async countBy<T extends object>(collection: Collection<T>, filter: Filter<T>, field: string): Promise<Map<string, number>> {
    const rows = await collection.aggregate<{ _id: string; n: number }>([{ $match: filter }, { $group: { _id: `$${field}`, n: { $sum: 1 } } }]).toArray();
    return new Map(rows.map((r) => [r._id, r.n]));
  }

  async createRole(projectKey: string, change: RoleChange, by: string): Promise<RoleRecord | "name_taken" | "no_project"> {
    try {
      return await this.tx(async (s) => {
        const found = await this.c.project.findOne({ key: projectKey }, { session: s, projection: { _id: 1 } });
        if (!found) return "no_project" as const;
        if (await this.c.role.findOne({ project_id: found._id, name: change.name }, { session: s, projection: { _id: 1 } })) return "name_taken" as const;
        const made: RoleDoc = { _id: randomUUID(), project_id: found._id, key: null, name: change.name, permissions: change.permissions, created_at: now() };
        await this.c.role.insertOne(made, { session: s });
        await this.record(s, { what: "role_made", project_id: found._id, by_person_id: by, role: made.name, note: change.permissions.join(", ") });
        return { id: made._id, name: made.name, key: made.key, permissions: made.permissions as Permission[] };
      });
    } catch (error) {
      if (brokenUnique(error) === "role_project_name") return "name_taken";
      throw error;
    }
  }

  async editRole(projectKey: string, roleId: string, change: RoleChange, by: string): Promise<"done" | "name_taken" | "not_found"> {
    if (!isId(roleId)) return "not_found";
    try {
      return await this.tx(async (s, call) => {
        const project = await this.c.project.findOne({ key: projectKey }, { session: s, projection: { _id: 1 } });
        if (!project) return "not_found" as const;
        const was = await this.c.role.findOne({ _id: roleId, project_id: project._id }, { session: s });
        if (!was) return "not_found" as const;
        // A refusal by the unique rule on names ends the transaction; it is caught below.
        await this.c.role.updateOne({ _id: roleId }, { $set: { name: change.name, permissions: change.permissions, held_by: call } }, { session: s });
        await this.record(s, { what: "role_edited", project_id: project._id, by_person_id: by, role: change.name, before: was.name === change.name ? null : was.name, note: change.permissions.join(", ") });
        return "done" as const;
      });
    } catch (error) {
      if (brokenUnique(error) === "role_project_name") return "name_taken";
      throw error;
    }
  }

  async deleteRole(projectKey: string, roleId: string, by: string): Promise<"done" | "in_use" | "not_found"> {
    if (!isId(roleId)) return "not_found";
    return this.tx(async (s, call) => {
      const project = await this.c.project.findOne({ key: projectKey }, { session: s, projection: { _id: 1 } });
      if (!project) return "not_found" as const;
      // Held, as giving it and making a key with it hold it, so one given at this moment is counted.
      const was = await this.hold(this.c.role, { _id: roleId, project_id: project._id }, s, call);
      if (!was) return "not_found" as const;
      // Refused while anyone has it (SQL's foreign key from memberships), or a working key does.
      if (await this.c.membership.findOne({ role_id: roleId }, { session: s, projection: { _id: 1 } })) return "in_use" as const;
      if (await this.c.access_key.findOne({ role_id: roleId, ...keyWorks() }, { session: s, projection: { _id: 1 } })) return "in_use" as const;
      // Turned-off keys let go of the role, keeping its name; its waiting invites go with it.
      await this.c.access_key.updateMany({ role_id: roleId }, { $set: { role_id: null } }, { session: s });
      await this.c.invite.deleteMany({ role_id: roleId }, { session: s });
      await this.c.role.deleteOne({ _id: roleId }, { session: s });
      await this.record(s, { what: "role_deleted", project_id: project._id, by_person_id: by, role: was.name });
      return "done" as const;
    });
  }

  async updateSettings(projectKey: string, change: SettingsChange, by: string): Promise<boolean> {
    return this.tx(async (s, call) => {
      const was = await this.hold(this.c.project, { key: projectKey }, s, call);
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
      const names = change.pageNames ? { page_names: change.pageNames } : {};
      await this.c.project.updateOne({ _id: was._id }, { $set: { name: change.name, allowed_origins: change.allowedOrigins, shared_folders: change.sharedFolders, ...limits, ...names } }, { session: s });
      await this.record(s, { what: "settings_changed", project_id: was._id, by_person_id: by, note: changed.join(", ") });
      // New page names group the project's comments again, in this same change.
      if (changed.includes("page names")) await this.regroup(s, was._id, change.pageNames!, false);
      return true;
    });
  }

  // Works out the page group of every comment of the project (or only those that have none yet),
  // a slice at a time, writing only the ones that change.
  private async regroup(s: ClientSession | undefined, projectId: string, names: PageName[], onlyMissing: boolean): Promise<void> {
    let after = 0;
    const missing: Filter<CommentDoc> = { $or: [{ page_group: "" }, { page_group: { $exists: false } }] };
    for (;;) {
      const rows = await this.c.comment
        .find({ project_id: projectId, number: { $gt: after }, ...(onlyMissing ? missing : {}) }, { session: s, projection: { _id: 1, number: 1, page_path: 1, page_group: 1 } })
        .sort({ number: 1 })
        .limit(REGROUP_SLICE)
        .toArray();
      const writes = rows.flatMap((row) => {
        const group = pageGroupOf(row.page_path, names);
        return group === row.page_group ? [] : [{ updateOne: { filter: { _id: row._id }, update: { $set: { page_group: group } } } }];
      });
      if (writes.length > 0) await this.c.comment.bulkWrite(writes, { session: s });
      if (rows.length < REGROUP_SLICE) return;
      after = rows[rows.length - 1]!.number;
    }
  }

  async fillPageGroups(): Promise<void> {
    const ids = await this.c.comment.distinct("project_id", { $or: [{ page_group: "" }, { page_group: { $exists: false } }] });
    for (const project of await this.c.project.find({ _id: { $in: ids } }, { projection: { _id: 1, page_names: 1 } }).toArray()) {
      await this.regroup(undefined, project._id, project.page_names ?? [], true);
    }
  }

  async deleteProject(projectKey: string, by: string): Promise<boolean> {
    return this.tx(async (s, call) => {
      const gone = await this.hold(this.c.project, { key: projectKey }, s, call);
      if (!gone) return false;
      // All it holds goes with it, as SQL's "delete it too" rules do.
      const id = gone._id;
      const o = { session: s };
      const comments = (await this.c.comment.find({ project_id: id }, { ...o, projection: { _id: 1 } }).toArray()).map((c) => c._id);
      const builds = (await this.c.build.find({ project_id: id }, { ...o, projection: { _id: 1 } }).toArray()).map((b) => b._id);
      const environments = (await this.c.environment.find({ project_id: id }, { ...o, projection: { _id: 1 } }).toArray()).map((e) => e._id);
      for (const slice of slices(comments)) await this.c.event.deleteMany({ comment_id: { $in: slice } }, o);
      await this.c.picture.deleteMany({ project_id: id }, o);
      await this.c.extra.deleteMany({ project_id: id }, o);
      await this.c.comment.deleteMany({ project_id: id }, o);
      await this.c.build_file.deleteMany({ project_id: id }, o);
      if (builds.length) await this.c.build.deleteMany({ project_id: id }, o);
      await this.c.deployed_commit.deleteMany({ environment_id: { $in: environments } }, o);
      await this.c.deploy.deleteMany({ environment_id: { $in: environments } }, o);
      await this.c.environment.deleteMany({ project_id: id }, o);
      await this.c.membership.deleteMany({ project_id: id }, o);
      await this.c.invite.deleteMany({ project_id: id }, o);
      await this.c.access_key.deleteMany({ project_id: id }, o);
      await this.c.widget_token.deleteMany({ project_id: id }, o);
      await this.c.role.deleteMany({ project_id: id }, o);
      await this.c.change_record.deleteMany({ project_id: id }, o);
      await this.c.project.deleteOne({ _id: id }, o);
      // Above projects: the project's own record goes with it.
      await this.record(s, { what: "project_deleted", by_person_id: by, note: `${gone.name} (${gone.key})` });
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

  private async memberRows(projectKey: string, personId: string | undefined): Promise<MemberRecord[]> {
    const project = await this.c.project.findOne({ key: projectKey }, { projection: { _id: 1 } });
    if (!project) return [];
    const memberships = await this.c.membership.find({ project_id: project._id, ...(personId !== undefined ? { person_id: personId } : {}) }).toArray();
    const people = await this.peopleById(memberships.map((m) => m.person_id));
    const roles = new Map((await this.c.role.find({ _id: { $in: memberships.map((m) => m.role_id) } }).toArray()).map((r) => [r._id, r]));
    return memberships
      .flatMap((m) => {
        const person = people.get(m.person_id);
        const role = roles.get(m.role_id);
        if (!person || !role || person.disabled_at !== null) return [];
        return [{ personId: person._id, name: person.name, email: person.email, since: m.created_at, role: { id: role._id, name: role.name, key: role.key, permissions: role.permissions as Permission[] } }];
      })
      .sort((a, b) => byText(a.name, b.name) || byText(a.email, b.email));
  }

  // ---------- Invites ----------

  async pendingInvites(projectKey: string): Promise<InviteRecord[]> {
    const project = await this.c.project.findOne({ key: projectKey }, { projection: { _id: 1 } });
    if (!project) return [];
    const invites = await this.c.invite.find({ project_id: project._id, used_at: null, cancelled_at: null, expires_at: { $gt: now() } }).sort({ created_at: -1 }).toArray();
    const roles = new Map((await this.c.role.find({ _id: { $in: invites.map((i) => i.role_id) } }).toArray()).map((r) => [r._id, r.name]));
    const people = await this.peopleById(invites.map((i) => i.made_by));
    return invites.flatMap((i) => {
      const role = roles.get(i.role_id);
      return role === undefined ? [] : [{ id: i._id, role, madeBy: i.made_by === null ? null : (people.get(i.made_by)?.name ?? null), expiresAt: i.expires_at }];
    });
  }

  async createInvite({ projectKey, roleName, tokenHash, expiresAt, by }: NewInvite): Promise<boolean> {
    return this.tx(async (s, call) => {
      const project = await this.c.project.findOne({ key: projectKey }, { session: s, projection: { _id: 1 } });
      if (!project) return false;
      const role = await this.hold(this.c.role, { project_id: project._id, name: roleName }, s, call);
      if (!role) return false;
      await this.c.invite.insertOne(
        { _id: randomUUID(), project_id: project._id, role_id: role._id, token_hash: tokenHash, made_by: by, created_at: now(), expires_at: expiresAt, used_at: null, used_by: null, cancelled_at: null },
        { session: s },
      );
      await this.record(s, { what: "invited", project_id: project._id, by_person_id: by, role: role.name });
      return true;
    });
  }

  async cancelInvite(projectKey: string, inviteId: string, by: string): Promise<boolean> {
    if (!isId(inviteId)) return false;
    return this.tx(async (s) => {
      const project = await this.c.project.findOne({ key: projectKey }, { session: s, projection: { _id: 1 } });
      if (!project) return false;
      const cancelled = await this.c.invite.findOneAndUpdate(
        { _id: inviteId, project_id: project._id, used_at: null, cancelled_at: null, expires_at: { $gt: now() } },
        { $set: { cancelled_at: now() } },
        { session: s },
      );
      if (!cancelled) return false;
      const had = await this.c.role.findOne({ _id: cancelled.role_id }, { session: s, projection: { name: 1 } });
      await this.record(s, { what: "invite_cancelled", project_id: project._id, by_person_id: by, role: had?.name ?? null });
      return true;
    });
  }

  async findInvite(tokenHash: string): Promise<InviteFacts | null> {
    const invite = await this.c.invite.findOne({ token_hash: tokenHash, used_at: null, cancelled_at: null, expires_at: { $gt: now() } });
    if (!invite) return null;
    const [project, role] = await Promise.all([this.c.project.findOne({ _id: invite.project_id }), this.c.role.findOne({ _id: invite.role_id })]);
    if (!project || !role) return null;
    const maker = invite.made_by === null ? null : await this.c.person.findOne({ _id: invite.made_by }, { projection: { name: 1 } });
    return { projectKey: project.key, projectName: project.name, role: role.name, invitedBy: maker?.name ?? null, expiresAt: invite.expires_at };
  }

  async acceptInvite({ tokenHash, as }: AcceptInvite): Promise<AcceptResult> {
    return this.tx(async (s, call) => {
      // Held until this ends: the same link used twice at once is used once.
      const found = await this.hold(this.c.invite, { token_hash: tokenHash, used_at: null, cancelled_at: null, expires_at: { $gt: now() } }, s, call);
      if (!found) return { refused: "link_used" as const };
      const place = (await this.c.project.findOne({ _id: found.project_id }, { session: s }))!;
      // Held, as deleting it holds it.
      const givenRole = await this.hold(this.c.role, { _id: found.role_id }, s, call);
      if (!givenRole) return { refused: "link_used" as const };
      let account: AccountRecord;
      if ("personId" in as) {
        const had = await this.c.membership.findOne({ project_id: found.project_id, person_id: as.personId }, { session: s });
        // Already on the project: the link is kept for whoever it was meant for.
        if (had) {
          const role = await this.c.role.findOne({ _id: had.role_id }, { session: s, projection: { name: 1 } });
          return { refused: "already_member" as const, role: role?.name ?? "", projectName: place.name };
        }
        account = accountOut((await this.c.person.findOne({ _id: as.personId }, { session: s }))!);
      } else {
        const existing = await this.c.person.findOne({ email: as.email }, { session: s });
        // Local mode's people (no password) may take the email; someone who can sign in already
        // signs in first and opens the link again.
        if (existing?.password_hash) return { refused: "email_taken" as const };
        const id = existing?._id ?? randomUUID();
        if (existing) await this.c.person.updateOne({ _id: id }, { $set: { name: as.name, password_hash: as.passwordHash } }, { session: s });
        else await this.c.person.insertOne({ _id: id, email: as.email, name: as.name, password_hash: as.passwordHash, owner: false, created_at: now(), disabled_at: null }, { session: s });
        account = accountOut((await this.c.person.findOne({ _id: id }, { session: s }))!);
      }
      await this.c.membership.insertOne({ _id: randomUUID(), project_id: found.project_id, person_id: account.id, role_id: found.role_id, created_at: now() }, { session: s });
      await this.c.invite.updateOne({ _id: found._id }, { $set: { used_at: now(), used_by: account.id } }, { session: s });
      await this.record(s, { what: "joined", project_id: found.project_id, by_person_id: account.id, about_person_id: account.id, role: givenRole.name });
      return { joined: { person: account, projectKey: place.key } };
    });
  }

  // ---------- Keys ----------

  async createKey({ projectKey, personId, roleName, name, hint, tokenHash, endsAt, by }: NewKey): Promise<NewKeyResult> {
    return this.tx(async (s, call) => {
      const project = await this.c.project.findOne({ key: projectKey }, { session: s, projection: { _id: 1 } });
      if (!project) return "no_project" as const;
      // Held, so the role cannot be deleted while its key is made (deleteRole).
      const given = await this.hold(this.c.role, { project_id: project._id, name: roleName }, s, call);
      if (!given) return "no_role" as const;
      // The person is held for the count, so two keys made at once count each other.
      const person = await this.hold(this.c.person, { _id: personId }, s, call);
      const working = await this.c.access_key.countDocuments({ project_id: project._id, person_id: personId, ...keyWorks() }, { session: s });
      if (working >= KEYS_PER_PERSON) return "too_many" as const;
      const made: KeyDoc = {
        _id: randomUUID(),
        project_id: project._id,
        person_id: personId,
        role_id: given._id,
        role_name: given.name,
        name,
        hint,
        token_hash: tokenHash,
        created_at: now(),
        last_used_at: null,
        ends_at: endsAt,
        turned_off_at: null,
        turned_off_by: null,
      };
      await this.c.access_key.insertOne(made, { session: s });
      await this.record(s, { what: "key_made", project_id: project._id, by_person_id: by, about_person_id: personId, role: given.name, note: name });
      return keyOut(made, person!);
    });
  }

  async findKey(tokenHash: string): Promise<KeyAuth | null> {
    const key = await this.c.access_key.findOne({ token_hash: tokenHash });
    if (!key) return null;
    const [project, person, role] = await Promise.all([
      this.c.project.findOne({ _id: key.project_id }, { projection: { key: 1 } }),
      this.c.person.findOne({ _id: key.person_id }),
      key.role_id === null ? null : this.c.role.findOne({ _id: key.role_id }),
    ]);
    if (!project || !person) return null;
    return {
      id: key._id,
      projectKey: project.key,
      person: accountOut(person),
      rolePermissions: role ? (role.permissions as Permission[]) : null,
      endsAt: key.ends_at,
      turnedOff: key.turned_off_at !== null,
      member: await this.memberAccess(person._id, project.key),
    };
  }

  async createWidgetToken(input: NewWidgetToken): Promise<boolean> {
    const project = await this.c.project.findOne({ key: input.projectKey }, { projection: { _id: 1 } });
    if (!project) return false;
    await this.c.widget_token.insertOne({
      _id: randomUUID(),
      project_id: project._id,
      person_id: input.personId,
      origin: input.origin,
      token_hash: input.tokenHash,
      created_at: now(),
      last_used_at: null,
      expires_at: input.expiresAt,
      ended_at: null,
    });
    return true;
  }

  async findWidgetToken(tokenHash: string): Promise<WidgetAuth | null> {
    const token = await this.c.widget_token.findOne({ token_hash: tokenHash });
    if (!token) return null;
    const [project, person] = await Promise.all([this.c.project.findOne({ _id: token.project_id }), this.c.person.findOne({ _id: token.person_id })]);
    if (!project || !person) return null;
    return {
      id: token._id,
      projectKey: project.key,
      allowedOrigins: project.allowed_origins,
      person: accountOut(person),
      expiresAt: token.expires_at,
      ended: token.ended_at !== null,
      member: await this.memberAccess(person._id, project.key),
    };
  }

  async widgetTokenUsed(id: string): Promise<void> {
    await this.c.widget_token.updateOne({ _id: id, $or: [{ last_used_at: null }, { last_used_at: { $lt: minuteAgo() } }] }, { $set: { last_used_at: now() } });
  }

  async endWidgetToken(id: string): Promise<void> {
    await this.c.widget_token.updateOne({ _id: id, ended_at: null }, { $set: { ended_at: now() } });
  }

  async endWidgetTokens(projectKey: string, personId: string, by: string): Promise<number> {
    return this.tx(async (s) => {
      const project = await this.c.project.findOne({ key: projectKey }, { session: s, projection: { _id: 1 } });
      if (!project) return 0;
      const ended = await this.c.widget_token.updateMany({ project_id: project._id, person_id: personId, ended_at: null, expires_at: { $gt: now() } }, { $set: { ended_at: now() } }, { session: s });
      const count = ended.modifiedCount;
      if (count) await this.record(s, { what: "widget_signed_out", project_id: project._id, by_person_id: by, about_person_id: personId, note: String(count) });
      return count;
    });
  }

  async keyUsed(keyId: string): Promise<void> {
    await this.c.access_key.updateOne({ _id: keyId, $or: [{ last_used_at: null }, { last_used_at: { $lt: minuteAgo() } }] }, { $set: { last_used_at: now() } });
  }

  async listKeys(projectKey: string, personId: string | null): Promise<KeyRecord[]> {
    const project = await this.c.project.findOne({ key: projectKey }, { projection: { _id: 1 } });
    if (!project) return [];
    const keys = await this.c.access_key.find({ project_id: project._id, ...(personId !== null ? { person_id: personId } : {}) }).toArray();
    const people = await this.peopleById(keys.map((k) => k.person_id));
    return keys
      .sort((a, b) => Number(works(b)) - Number(works(a)) || b.created_at.getTime() - a.created_at.getTime())
      .flatMap((k) => {
        const person = people.get(k.person_id);
        return person ? [keyOut(k, person)] : [];
      });
  }

  async findKeyOn(projectKey: string, keyId: string): Promise<KeyRecord | null> {
    if (!isId(keyId)) return null;
    const project = await this.c.project.findOne({ key: projectKey }, { projection: { _id: 1 } });
    if (!project) return null;
    const key = await this.c.access_key.findOne({ _id: keyId, project_id: project._id });
    if (!key) return null;
    const person = await this.c.person.findOne({ _id: key.person_id });
    return person ? keyOut(key, person) : null;
  }

  async turnOffKey(projectKey: string, keyId: string, by: string): Promise<boolean> {
    if (!isId(keyId)) return false;
    return this.tx(async (s) => {
      const project = await this.c.project.findOne({ key: projectKey }, { session: s, projection: { _id: 1 } });
      if (!project) return false;
      const off = await this.c.access_key.findOneAndUpdate({ _id: keyId, project_id: project._id, turned_off_at: null }, { $set: { turned_off_at: now(), turned_off_by: by } }, { session: s });
      if (!off) return false;
      await this.record(s, { what: "key_turned_off", project_id: project._id, by_person_id: by, about_person_id: off.person_id, role: off.role_name, note: off.name });
      return true;
    });
  }

  // ---------- Comments ----------

  async createComment({ projectId, author, data, codeLocation, clearedByAuthor }: CreateComment): Promise<CreateCommentResult> {
    const earlier = await this.idByClient(projectId, data.client_id);
    if (earlier) return { comment: (await this.byId(earlier))!, created: false };
    const url = new URL(data.page.url);
    try {
      const id = await this.tx(async (s) => {
        const commentId = randomUUID();
        const env = await this.environment(s, projectId, data.environment);
        const at = now();
        // The thread's first line, before the number: raising it holds the project until this
        // transaction ends, so every comment sent at the same moment waits for it, and the less
        // that comes after it, the sooner the next one runs.
        await this.c.event.insertOne(
          { _id: randomUUID(), comment_id: commentId, seq: 1, actor_person_id: author.personId, actor_key_id: author.keyId, type: "created", text: null, from_status: null, to_status: "open", commit: null, to_person_id: null, created_at: at },
          { session: s },
        );
        // Raises the project's next number and reads the one taken.
        const raised = await this.c.project.findOneAndUpdate({ _id: projectId }, { $inc: { next_comment_number: 1 } }, { session: s, projection: { next_comment_number: 1, page_names: 1 } });
        if (!raised) throw new Error(`Pinpoint: project ${projectId} vanished while a comment was made.`);
        const row: CommentDoc = {
          _id: commentId,
          project_id: projectId,
          number: raised.next_comment_number,
          client_id: data.client_id,
          environment_id: env,
          commit: data.commit,
          changed: data.changed,
          author_id: author.personId,
          author_key_id: author.keyId,
          kind: data.kind,
          status: "open",
          title: data.title,
          text: data.text,
          page_url: data.page.url,
          page_path: url.pathname + url.search,
          page_group: pageGroupOf(url.pathname, raised.page_names ?? []),
          page_title: data.page.title,
          viewport: JSON.stringify(data.page.viewport),
          browser: data.page.browser,
          app_context: JSON.stringify(data.app_context),
          anchor: JSON.stringify(data.anchor),
          plain_name: data.plain_name,
          tag: data.tag,
          code_location: codeLocation,
          requests: JSON.stringify(data.requests),
          errors: JSON.stringify(data.errors),
          steps: JSON.stringify(data.steps),
          claimed_by: null,
          claimed_key_id: null,
          passed_to: data.for_person ?? null,
          fix_commit: null,
          screen_left_out: null,
          created_at: at,
          updated_at: at,
          events: 1,
        };
        await this.c.comment.insertOne(row, { session: s });
        // Who it is for, then each person named with @ (D-169), checked by the route beforehand.
        const by = { comment_id: commentId, actor_person_id: author.personId, actor_key_id: author.keyId };
        if (data.for_person) await this.addEvent(s, { ...by, type: "passed", to_person_id: data.for_person });
        for (const person of data.tagged ?? []) await this.addEvent(s, { ...by, type: "tagged", to_person_id: person });
        if (clearedByAuthor) await this.addEvent(s, { ...by, type: "cleared" });
        await this.addWords(s, commentId, projectId, commentWords({ title: data.title, text: data.text, plainName: data.plain_name, pagePath: url.pathname, codeLocation }), true);
        return row._id;
      });
      return { comment: (await this.byId(id))!, created: true };
    } catch (error) {
      // Two sends of the same comment at the same moment: the second finds the first.
      if (brokenUnique(error) === "comment_project_client") {
        const id = await this.idByClient(projectId, data.client_id);
        if (id) return { comment: (await this.byId(id))!, created: false };
      }
      throw error;
    }
  }

  // The environment's id, made the first time it is used.
  private async environment(s: ClientSession, projectId: string, name: EnvironmentName): Promise<string> {
    const env = await this.c.environment.findOneAndUpdate(
      { project_id: projectId, name },
      { $setOnInsert: { _id: randomUUID(), base_url: null, live_commit: null, live_since: null } },
      { session: s, upsert: true, returnDocument: "after", projection: { _id: 1 } },
    );
    return env!._id;
  }

  async getComment(number: string): Promise<Comment | null> {
    const ref = await this.findCommentRef(number);
    return ref ? this.byId(ref.id) : null;
  }

  async findCommentRef(number: string): Promise<CommentRef | null> {
    const parsed = parseNumber(number);
    if (!parsed) return null;
    const project = await this.c.project.findOne({ key: parsed.projectKey }, { projection: { _id: 1 } });
    if (!project) return null;
    const row = await this.c.comment.findOne({ project_id: project._id, number: parsed.n }, { projection: { _id: 1 } });
    return row ? { id: row._id, number: formatNumber(parsed.projectKey, parsed.n), projectKey: parsed.projectKey } : null;
  }

  // A project's comments narrowed by a filter, all of it or all but one part (the counts leave out
  // the part they count); null when the project, or the environment asked for, has none.
  private async commentMatch(
    projectKey: string,
    f: CommentFilter,
  ): Promise<{ projectId: string; parts: (except?: FacetName) => Filter<CommentDoc>[]; forMe: Filter<CommentDoc> | null; scores: Map<string, number> | null } | null> {
    const project = await this.c.project.findOne({ key: projectKey }, { projection: { _id: 1 } });
    if (!project) return null;
    let envId: string | null = null;
    if (f.environment !== undefined) {
      const env = await this.c.environment.findOne({ project_id: project._id, name: f.environment }, { projection: { _id: 1 } });
      envId = env?._id ?? "none";
    }
    // Search (D-151): the comments holding every word, as itself or a word close to it, each with
    // its score: for each word, the weight of the best place it was found in, doubled when it is the
    // word itself.
    let scores: Map<string, number> | null = null;
    for (const w of f.words ?? []) {
      const rows = await this.c.comment_word.find({ project_id: project._id, word: { $in: w.close } }, { projection: { comment_id: 1, word: 1, weight: 1 } }).toArray();
      const best = new Map<string, number>();
      for (const r of rows) if (scores === null || scores.has(r.comment_id)) best.set(r.comment_id, Math.max(best.get(r.comment_id) ?? 0, r.word === w.word ? r.weight * 2 : r.weight));
      scores = new Map([...best].map(([id, score]) => [id, score + (scores?.get(id) ?? 0)]));
    }
    const found = scores;
    const forMe = f.me === undefined ? null : await this.forMe(f.me);
    const parts = (except?: FacetName) => {
      const all: Filter<CommentDoc>[] = [{ project_id: project._id }];
      if (found !== null) all.push({ _id: { $in: [...found.keys()] } });
      if (f.number !== undefined) all.push({ number: f.number });
      if (envId !== null && except !== "environment") all.push({ environment_id: envId });
      if (f.status !== undefined && except !== "status") all.push({ status: { $in: f.status } });
      if (f.kind !== undefined && except !== "kind") all.push({ kind: { $in: f.kind } });
      if (f.claimedBy !== undefined) all.push({ claimed_by: f.claimedBy });
      if (f.claimed !== undefined && except !== "claimed") all.push({ claimed_by: { $in: f.claimed } });
      if (f.author !== undefined && except !== "author") all.push({ author_id: { $in: f.author } });
      if (f.group !== undefined && except !== "group") all.push({ page_group: f.group });
      if (f.since !== undefined) all.push({ created_at: { $gte: f.since } });
      if (f.until !== undefined) all.push({ created_at: { $lt: f.until } });
      if (f.forMe === true && forMe !== null) all.push(forMe);
      if (f.page !== undefined) all.push({ $or: [{ page_path: f.page }, { page_path: { $regex: startingWith(`${f.page}?`) } }] });
      // The file itself, or anything inside the folder, in any of its places: drawn at, used at, leading.
      if (f.file !== undefined) {
        const inFolder = startingWith(`${f.file}/`);
        all.push({ $or: ["leading", "drawn_at", "used_at"].flatMap((place) => [{ [`code_location.${place}.file`]: f.file }, { [`code_location.${place}.file`]: { $regex: inFolder } }]) });
      }
      return all;
    };
    return { projectId: project._id, parts, forMe, scores: found };
  }

  async pinsOn(projectKey: string, environment: EnvironmentName, page: string, me: string, limit: number): Promise<Pins> {
    const match = await this.commentMatch(projectKey, { limit, environment, page });
    if (!match) return { items: [], more: false };
    const projection = { number: 1, kind: 1, status: 1, title: 1, text: 1, commit: 1, anchor: 1, plain_name: 1, created_at: 1, author_id: 1, author_key_id: 1, claimed_by: 1, claimed_key_id: 1, passed_to: 1 };
    const rows = await this.c.comment.find({ $and: match.parts() }, { projection }).sort({ number: -1 }).limit(limit + 1).toArray();
    const shown = rows.slice(0, limit);
    const [people, closeUps, tagged] = await Promise.all([
      this.peopleById(shown.flatMap((r) => [r.author_id, r.claimed_by, r.passed_to ?? null])),
      // Each one's close-up, for a pin that cannot be placed (8.3).
      this.c.picture.find({ comment_id: { $in: shown.map((r) => r._id) }, kind: "close_up", removed_at: null }, { projection: { _id: 1, comment_id: 1 } }).toArray(),
      // Those that tag the asker (D-169), for the "mine" filter.
      this.c.event.find({ comment_id: { $in: shown.map((r) => r._id) }, type: "tagged", to_person_id: me }, { projection: { comment_id: 1 } }).toArray(),
    ]);
    const taggedMe = new Set(tagged.map((e) => e.comment_id));
    const nameOf = (personId: string | null) => (personId === null ? null : (people.get(personId)?.name ?? null));
    const closeUpOf = new Map(closeUps.map((p) => [p.comment_id, p._id]));
    const items = shown.map((r): Pin => {
      const claimer = shownName(nameOf(r.claimed_by), r.claimed_key_id);
      return {
        number: formatNumber(projectKey, r.number),
        kind: r.kind,
        status: r.status,
        title: r.title,
        text: r.text,
        author: { name: shownName(nameOf(r.author_id), r.author_key_id)! },
        commit: r.commit,
        anchor: JSON.parse(r.anchor),
        plain_name: r.plain_name,
        claimed_by: claimer === null ? null : { name: claimer },
        passed_to: r.passed_to ? { name: nameOf(r.passed_to) ?? "someone" } : null,
        created_at: r.created_at.toISOString(),
        close_up: closeUpOf.get(r._id) ?? null,
        mine: { made: r.author_id === me, claimed: r.claimed_by === me, passed: (r.passed_to ?? null) === me, tagged: taggedMe.has(r._id) },
      };
    });
    return { items, more: rows.length > limit };
  }

  async listComments(projectKey: string, page: CommentFilter): Promise<PageOf<CommentSummary>> {
    const ranked = page.words !== undefined && page.words.length > 0;
    const before = ranked || page.next === undefined ? null : fromCursor(page.next);
    const after = ranked && page.next !== undefined ? fromRankedCursor(page.next) : null;
    const match = await this.commentMatch(projectKey, page);
    if (!match) return { items: [], next: null };
    const all = match.parts();
    if (before !== null) all.push({ number: { $lt: before } });
    const projection = {
      number: 1, kind: 1, status: 1, title: 1, text: 1, author_id: 1, author_key_id: 1, claimed_by: 1, claimed_key_id: 1, passed_to: 1,
      environment_id: 1, plain_name: 1, created_at: 1, updated_at: 1, page_url: 1, page_group: 1, code_location: 1,
    };
    let rows: WithId<CommentDoc>[];
    const scoreOf = (id: string) => match.scores?.get(id) ?? 0;
    if (ranked) {
      // Ranked by score, then number: the matching comments' numbers are read, ordered here, and only
      // the page's own comments read in full.
      const order = (await this.c.comment.find({ $and: all }, { projection: { _id: 1, number: 1 } }).toArray())
        .map((r) => ({ id: r._id, number: r.number, score: scoreOf(r._id) }))
        .sort((a, b) => b.score - a.score || b.number - a.number)
        .filter((r) => after === null || r.score < after.score || (r.score === after.score && r.number < after.number))
        .slice(0, page.limit + 1);
      const full = new Map((await this.c.comment.find({ _id: { $in: order.map((r) => r.id) } }, { projection }).toArray()).map((r) => [r._id, r]));
      rows = order.flatMap((r) => full.get(r.id) ?? []);
    } else {
      rows = await this.c.comment.find({ $and: all }, { projection }).sort({ number: -1 }).limit(page.limit + 1).toArray();
    }
    const shown = rows.slice(0, page.limit);
    const people = await this.peopleById(shown.flatMap((r) => [r.author_id, r.claimed_by, r.passed_to ?? null]));
    const environments = new Map((await this.c.environment.find({ _id: { $in: [...new Set(shown.map((r) => r.environment_id))] } }).toArray()).map((e) => [e._id, e.name]));
    // When each one being worked on was last claimed: the newest "claimed" line of its thread.
    const working = shown.filter((r) => r.status === "in_progress").map((r) => r._id);
    const claimedAt = new Map(
      working.length === 0
        ? []
        : (
            await this.c.event
              .aggregate<{ _id: string; at: Date }>([{ $match: { comment_id: { $in: working }, type: "claimed" } }, { $group: { _id: "$comment_id", at: { $max: "$created_at" } } }])
              .toArray()
          ).map((r) => [r._id, r.at]),
    );
    const items = shown.map((row) => {
      // Being worked on, or reopened for whoever worked on it last (D-166).
      const claimer = (row.status === "in_progress" || row.status === "reopened") && row.claimed_by !== null ? shownName(people.get(row.claimed_by)?.name ?? null, row.claimed_key_id) : null;
      return {
        number: formatNumber(projectKey, row.number),
        kind: row.kind,
        status: row.status,
        title: row.title,
        text: row.text,
        author: { name: shownName(people.get(row.author_id)?.name ?? null, row.author_key_id)! },
        environment: environments.get(row.environment_id) as EnvironmentName,
        plain_name: row.plain_name,
        created_at: row.created_at.toISOString(),
        updated_at: row.updated_at.toISOString(),
        page_url: row.page_url,
        page_group: row.page_group ?? "",
        leading: row.code_location.leading,
        claimed_by: claimer === null ? null : { name: claimer },
        claimed_at: claimer === null ? null : (claimedAt.get(row._id)?.toISOString() ?? null),
        passed_to: row.passed_to ? { name: people.get(row.passed_to)?.name ?? "Someone" } : null,
      };
    });
    const last = rows[page.limit - 1];
    const more = rows.length > page.limit && last;
    return { items, next: more ? (ranked ? rankedCursorFor(scoreOf(last._id), last.number) : `n${last.number}`) : null };
  }

  async commentFacets(projectKey: string, f: CommentFilter): Promise<CommentFacets> {
    const empty: CommentFacets = { total: 0, status: [], kind: [], environment: [], group: [], author: [], claimed: [], for_me: 0 };
    const match = await this.commentMatch(projectKey, f);
    if (!match) return empty;
    // Every part in one read: the project's comments, then each count with its own filter.
    const by = (except: FacetName | undefined, field: string, more: Filter<CommentDoc>[] = []) => [{ $match: { $and: [...match.parts(except), ...more] } }, { $group: { _id: `$${field}`, n: { $sum: 1 } } }];
    type Counted = { _id: string | null; n: number }[];
    const [found] = await this.c.comment
      .aggregate<Record<"total" | "for_me" | FacetName, Counted>>([
        { $match: { project_id: match.projectId } },
        {
          $facet: {
            total: [{ $match: { $and: match.parts() } }, { $group: { _id: null, n: { $sum: 1 } } }],
            status: by("status", "status"),
            kind: by("kind", "kind"),
            environment: by("environment", "environment_id"),
            group: by("group", "page_group"),
            author: by("author", "author_id"),
            claimed: by("claimed", "claimed_by", [{ claimed_by: { $ne: null } }]),
            // What picking For you gives: everything else as it is, and only what waits on whoever asks.
            for_me: [{ $match: { $and: [...match.parts(), match.forMe ?? { _id: { $in: [] } }] } }, { $group: { _id: null, n: { $sum: 1 } } }],
          },
        },
      ])
      .toArray();
    if (!found) return empty;
    const byCount = <T extends { count: number }>(rows: T[], name: (row: T) => string) => rows.sort((a, b) => b.count - a.count || byText(name(a), name(b)));
    const values = <V extends string>(rows: Counted, as: (id: string) => V | undefined = (id) => id as V) =>
      byCount(rows.flatMap((r) => { const value = as(r._id ?? ""); return value === undefined ? [] : [{ value, count: r.n }]; }), (r) => r.value);
    const environments = new Map((await this.c.environment.find({ project_id: match.projectId }).toArray()).map((e) => [e._id, e.name as EnvironmentName]));
    const people = await this.peopleById([...found.author, ...found.claimed].map((r) => r._id));
    const named = (rows: Counted) => byCount(rows.flatMap((r) => { const p = r._id === null ? undefined : people.get(r._id); return p ? [{ id: p._id, name: p.name, count: r.n }] : []; }), (r) => r.name);
    return {
      total: found.total[0]?.n ?? 0,
      status: values<CommentStatus>(found.status),
      kind: values<CommentKind>(found.kind),
      environment: values<EnvironmentName>(found.environment, (id) => environments.get(id)),
      group: values(found.group),
      author: named(found.author),
      claimed: named(found.claimed),
      for_me: found.for_me[0]?.n ?? 0,
    };
  }

  async environmentCounts(projectKey: string): Promise<{ environment: EnvironmentName; count: number }[]> {
    const project = await this.c.project.findOne({ key: projectKey }, { projection: { _id: 1 } });
    if (!project) return [];
    const counts = await this.countBy(this.c.comment, { project_id: project._id }, "environment_id");
    const environments = await this.c.environment.find({ _id: { $in: [...counts.keys()] } }).toArray();
    return environments.map((e) => ({ environment: e.name as EnvironmentName, count: counts.get(e._id)! }));
  }

  async addReply(commentId: string, actor: Actor, text: string): Promise<void> {
    await this.tx(async (s) => {
      await this.addEvent(s, { comment_id: commentId, actor_person_id: actor.personId, actor_key_id: actor.keyId, type: "reply", text }, true);
    });
  }

  async clearForAgents(commentId: string, actor: Actor): Promise<boolean> {
    return this.tx(async (s, call) => {
      // Held until this transaction ends, so two clears at once add one line.
      const row = await this.hold(this.c.comment, { _id: commentId }, s, call);
      if (!row) throw new Error(`Pinpoint: comment ${commentId} vanished while it was cleared.`);
      if (await this.c.event.findOne({ comment_id: commentId, type: "cleared" }, { session: s, projection: { _id: 1 } })) return false;
      await this.addEvent(s, { comment_id: commentId, actor_person_id: actor.personId, actor_key_id: actor.keyId, type: "cleared" }, true);
      return true;
    });
  }

  async clearedAmong(projectKey: string, numbers: readonly string[]): Promise<Set<string>> {
    const ns = numbers.map(parseNumber).filter((p): p is NonNullable<typeof p> => p !== null && p.projectKey === projectKey).map((p) => p.n);
    if (ns.length === 0) return new Set();
    const project = await this.c.project.findOne({ key: projectKey }, { projection: { _id: 1 } });
    if (!project) return new Set();
    const rows = await this.c.comment.find({ project_id: project._id, number: { $in: ns } }, { projection: { _id: 1, number: 1 } }).toArray();
    const cleared = new Set(await this.c.event.distinct("comment_id", { comment_id: { $in: rows.map((r) => r._id) }, type: "cleared" }));
    return new Set(rows.filter((r) => cleared.has(r._id)).map((r) => formatNumber(projectKey, r.number)));
  }

  async moveComment(commentId: string, actor: Actor, move: Move): Promise<MoveRefused | null> {
    return this.tx(async (s, call) => {
      // Held until this transaction ends: a second change at the same moment runs after, and reads
      // the status this one left.
      const row = await this.hold(this.c.comment, { _id: commentId }, s, call);
      if (!row) throw new Error(`Pinpoint: comment ${commentId} vanished while it was changed.`);
      const claimedByActor = row.claimed_by === actor.personId;
      const authoredByActor = row.author_id === actor.personId;
      // Works on it, or it was passed on to them (D-177).
      const holdsIt = claimedByActor || (row.passed_to ?? null) === actor.personId;
      const fits = move.from.includes(row.status) && (move.onlyKind === null || row.kind === move.onlyKind) && (!move.onlyClaimer || claimedByActor) && (!move.onlyAuthor || authoredByActor) && (!move.onlyHolder || row.status !== "in_progress" || holdsIt);
      if (!fits) return { status: row.status, kind: row.kind, claimedByActor, authoredByActor, holdsIt };
      await this.c.comment.updateOne(
        { _id: commentId },
        {
          $set: {
            status: move.to,
            updated_at: now(),
            ...(move.claim === "set" ? { claimed_by: actor.personId, claimed_key_id: actor.keyId } : move.claim === "clear" ? { claimed_by: null, claimed_key_id: null } : {}),
            ...(move.setsFix ? { fix_commit: move.fixCommit } : {}),
          },
        },
        { session: s },
      );
      await this.addEvent(s, {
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
      if (move.to === "fixed") await this.liveIfShipped(s, commentId);
      return null;
    });
  }

  async addLink(commentId: string, actor: Actor, url: string, label: string | null, most: number): Promise<ExtraRefused | null> {
    return this.addExtra(commentId, actor, most, { kind: "link", url, label, storage_key: null, width: null, height: null, bytes: null }, url);
  }

  async addExtraImage(image: NewExtraImage, most: number): Promise<ExtraRefused | null> {
    return this.addExtra(image.commentId, image.actor, most, { kind: "image", url: null, label: null, storage_key: image.storageKey, width: image.width, height: image.height, bytes: image.bytes }, null, image.id);
  }

  // One extra and its thread line, counted with the comment held (D-156).
  private async addExtra(commentId: string, actor: Actor, most: number, extra: Pick<ExtraDoc, "kind" | "url" | "label" | "storage_key" | "width" | "height" | "bytes">, line: string | null, id: string = randomUUID()): Promise<ExtraRefused | null> {
    return this.tx(async (s, call) => {
      const row = await this.hold(this.c.comment, { _id: commentId }, s, call);
      if (!row) throw new Error(`Pinpoint: comment ${commentId} vanished while something was added to it.`);
      const count = await this.c.extra.countDocuments({ comment_id: commentId }, { session: s });
      if (count >= most) return { why: "limit" as const, count };
      await this.c.extra.insertOne({ _id: id, comment_id: commentId, project_id: row.project_id, added_by: actor.personId, added_key_id: actor.keyId, created_at: now(), ...extra }, { session: s });
      await this.addEvent(s, { comment_id: commentId, actor_person_id: actor.personId, actor_key_id: actor.keyId, type: "extra_added", text: line }, true);
      return null;
    });
  }

  async findExtraImage(id: string): Promise<ExtraFile | null> {
    const row = await this.c.extra.findOne({ _id: id, kind: "image" });
    if (!row || !row.storage_key) return null;
    const projectKey = await this.projectKeyOf(row.project_id);
    return projectKey === null ? null : { id: row._id, storageKey: row.storage_key, projectKey };
  }

  async passComment(commentId: string, actor: Actor, to: string, note: string, most: number | null, anyone: boolean): Promise<PassRefused | null> {
    return this.tx(async (s, call) => {
      // Held like a status change, so two passes at the same moment are counted one after the other.
      const row = await this.hold(this.c.comment, { _id: commentId }, s, call);
      if (!row) throw new Error(`Pinpoint: comment ${commentId} vanished while it was passed on.`);
      if (row.status === "accepted" || row.status === "wont_do") return { why: "closed" as const, status: row.status };
      if (row.status === "in_progress" && !anyone && row.claimed_by !== actor.personId && (row.passed_to ?? null) !== actor.personId) return { why: "held" as const };
      const passes = await this.c.event.countDocuments({ comment_id: commentId, type: "passed" }, { session: s });
      if (most !== null && passes >= most) return { why: "limit" as const, passes };
      await this.c.comment.updateOne({ _id: commentId }, { $set: { passed_to: to, updated_at: now() } }, { session: s });
      await this.addEvent(s, { comment_id: commentId, actor_person_id: actor.personId, actor_key_id: actor.keyId, type: "passed", text: note, to_person_id: to });
      return null;
    });
  }

  async passTargets(projectKey: string): Promise<PassTarget[]> {
    const project = await this.c.project.findOne({ key: projectKey }, { projection: { _id: 1 } });
    if (!project) return [];
    const memberships = await this.c.membership.find({ project_id: project._id }).toArray();
    const [roles, people, owners] = await Promise.all([
      this.c.role.find({ _id: { $in: [...new Set(memberships.map((m) => m.role_id))] } }).toArray(),
      this.c.person.find({ _id: { $in: memberships.map((m) => m.person_id) }, disabled_at: null }, { projection: { name: 1 } }).toArray(),
      this.c.person.find({ owner: true, disabled_at: null }, { projection: { name: 1 } }).toArray(),
    ]);
    const roleOf = new Map(roles.map((r) => [r._id, r.permissions as string[]]));
    const nameOf = new Map(people.map((p) => [p._id, p.name]));
    const members = memberships.filter((m) => nameOf.has(m.person_id)).map((m) => ({ id: m.person_id, name: nameOf.get(m.person_id)!, permissions: roleOf.get(m.role_id) ?? [] }));
    return passTargetsOf(members, owners.map((o) => ({ id: o._id, name: o.name })));
  }

  async linkCommit(
    commentId: string,
    actor: Actor,
    named: NamedCommit,
    plan: (state: CommitState) => CommitPlan,
  ): Promise<"fixed" | "live" | "mentioned" | "already"> {
    return this.tx(async (s, call) => {
      // Held like a status change, so a hook and a deploy report sending the same commit at the
      // same moment link it once.
      const row = await this.hold(this.c.comment, { _id: commentId }, s, call);
      if (!row) throw new Error(`Pinpoint: comment ${commentId} vanished while a commit was linked.`);
      // Every link and mention is a thread line holding its commit (a fix linked by hand too).
      const seen = await this.c.event.findOne({ comment_id: commentId, commit: named.commit, type: { $in: ["fix_linked", "commit_mentioned"] } }, { session: s, projection: { _id: 1 } });
      if (seen) return "already";
      const who = { comment_id: commentId, actor_person_id: actor.personId, actor_key_id: actor.keyId };
      const planned = plan({ status: row.status, claimedByActor: row.claimed_by === actor.personId, passedToActor: (row.passed_to ?? null) === actor.personId });
      if (planned.kind === "mention") {
        const text = planned.note ? `${named.line}\n\n${planned.note}` : named.line;
        await this.addEvent(s, { ...who, type: "commit_mentioned", text, commit: named.commit }, true);
        return "mentioned";
      }
      if (planned.claimFirst) await this.addEvent(s, { ...who, type: "claimed", from_status: row.status, to_status: "in_progress", to_person_id: takenFrom(row.claimed_by, actor.personId) });
      // From in progress, or straight from open or reopened when a deploy links it (D-118).
      const from = planned.claimFirst ? "in_progress" : row.status;
      const said = planned.note ? `${named.line}\n\n${planned.note}` : named.line;
      await this.addEvent(s, { ...who, type: "fix_linked", text: said, from_status: from, to_status: "fixed", commit: named.commit });
      await this.c.comment.updateOne(
        { _id: commentId },
        { $set: { status: "fixed", fix_commit: named.commit, updated_at: now(), ...(planned.claimFirst ? { claimed_by: actor.personId, claimed_key_id: actor.keyId } : {}) } },
        { session: s },
      );
      return (await this.liveIfShipped(s, commentId)) ? "live" : "fixed";
    });
  }

  // A fixed comment whose fix commit is deployed where it was made becomes live, with a thread line
  // naming the deploy that first held the commit (12.3). Called inside the comment's own transaction.
  private async liveIfShipped(s: ClientSession, commentId: string): Promise<boolean> {
    const comment = await this.c.comment.findOne({ _id: commentId, status: "fixed" }, { session: s, projection: { environment_id: 1, fix_commit: 1 } });
    if (!comment || comment.fix_commit === null) return false;
    const held = await this.c.deployed_commit.findOne({ environment_id: comment.environment_id, commit: comment.fix_commit }, { session: s });
    if (!held) return false;
    const deploy = await this.c.deploy.findOne({ _id: held.deploy_id }, { session: s, projection: { commit: 1 } });
    if (!deploy) return false;
    await this.c.comment.updateOne({ _id: commentId }, { $set: { status: "live", updated_at: now() } }, { session: s });
    await this.addEvent(s, { comment_id: commentId, type: "fix_live", from_status: "fixed", to_status: "live", commit: deploy.commit });
    return true;
  }

  // ---------- Pictures ----------

  async addPicture(input: NewPicture): Promise<{ picture: PictureRecord; created: boolean }> {
    const comment = await this.c.comment.findOne({ _id: input.commentId }, { projection: { project_id: 1 } });
    if (!comment) throw new Error(`Pinpoint: comment ${input.commentId} is not there for its picture.`);
    // One per comment and kind: a second of the same kind finds the first and keeps it.
    const tried = await this.c.picture.updateOne(
      { comment_id: input.commentId, kind: input.kind },
      {
        $setOnInsert: {
          _id: input.id,
          project_id: comment.project_id,
          storage_key: input.storageKey,
          width: input.width,
          height: input.height,
          bytes: input.bytes,
          mixed: input.mixed,
          removed_at: null,
          created_at: now(),
        },
      },
      { upsert: true },
    );
    const kept = (await this.c.picture.findOne({ comment_id: input.commentId, kind: input.kind }))!;
    const projectKey = (await this.projectKeyOf(comment.project_id))!;
    return { picture: pictureOut(kept, projectKey), created: tried.upsertedCount > 0 };
  }

  async findPicture(id: string): Promise<PictureRecord | null> {
    if (!isId(id)) return null;
    const row = await this.c.picture.findOne({ _id: id, removed_at: null });
    if (!row) return null;
    const projectKey = await this.projectKeyOf(row.project_id);
    return projectKey === null ? null : pictureOut(row, projectKey);
  }

  // ---------- Review builds (design.md 4.6, D-018, M3 step 7) ----------

  async saveBuild(projectId: string, list: BuildList): Promise<string[]> {
    return this.tx(async (s) => {
      const builtAt = new Date(list.builtAt);
      const build = await this.c.build.findOneAndUpdate(
        { project_id: projectId, commit: list.commit },
        { $set: { changed: list.changed, built_at: builtAt, updated_at: now() }, $setOnInsert: { _id: randomUUID(), created_at: now() } },
        { session: s, upsert: true, returnDocument: "after", projection: { _id: 1 } },
      );
      const buildId = build!._id;
      await this.c.build_file.deleteMany({ build_id: buildId }, { session: s });
      for (const slice of slices(list.files)) {
        await this.c.build_file.insertMany(
          slice.map((f) => ({ build_id: buildId, project_id: projectId, file_code: f.code, file: f.file, piece_fingerprint: f.piece })),
          { session: s },
        );
      }
      const listed = [...new Set(list.files.map((f) => f.piece))];
      const stored = new Set<string>();
      for (const slice of slices(listed)) for (const p of await this.c.piece.find({ _id: { $in: slice } }, { session: s, projection: { _id: 1 } }).toArray()) stored.add(p._id);
      return listed.filter((f) => !stored.has(f));
    });
  }

  async pieceListed(projectId: string, fingerprint: string): Promise<boolean> {
    return (await this.c.build_file.findOne({ project_id: projectId, piece_fingerprint: fingerprint }, { projection: { _id: 1 } })) !== null;
  }

  async savePiece(fingerprint: string, data: Piece): Promise<boolean> {
    const tried = await this.c.piece.updateOne(
      { _id: fingerprint },
      { $setOnInsert: { file: data.file, elements: JSON.stringify(data.elements), no_root: data.noRoot, created_at: now() } },
      { upsert: true },
    );
    return tried.upsertedCount > 0;
  }

  async buildsCompletedBy(projectId: string, fingerprint: string): Promise<string[]> {
    const builds = await this.c.build_file.distinct("build_id", { project_id: projectId, piece_fingerprint: fingerprint });
    const done: string[] = [];
    for (const buildId of builds) {
      const pieces = await this.c.build_file.distinct("piece_fingerprint", { build_id: buildId });
      let stored = 0;
      for (const slice of slices(pieces)) stored += await this.c.piece.countDocuments({ _id: { $in: slice } });
      if (stored < pieces.length) continue;
      const build = await this.c.build.findOne({ _id: buildId }, { projection: { commit: 1 } });
      if (build) done.push(build.commit);
    }
    return done;
  }

  async buildPieces(projectId: string, commit: string, codes: string[]): Promise<Map<string, PieceFile>> {
    const found = new Map<string, PieceFile>();
    if (codes.length === 0) return found;
    const build = await this.c.build.findOne({ project_id: projectId, commit }, { projection: { _id: 1 } });
    if (!build) return found;
    const files = await this.c.build_file.find({ build_id: build._id, file_code: { $in: codes } }).toArray();
    const pieces = new Map((await this.c.piece.find({ _id: { $in: [...new Set(files.map((f) => f.piece_fingerprint))] } }).toArray()).map((p) => [p._id, p]));
    for (const f of files) {
      const piece = pieces.get(f.piece_fingerprint);
      if (piece) found.set(f.file_code, { file: f.file, elements: JSON.parse(piece.elements) });
    }
    return found;
  }

  async waitingComments(projectId: string, commit: string): Promise<WaitingComment[]> {
    const rows = await this.c.comment.find({ project_id: projectId, commit, "code_location.source": "none" }, { projection: { anchor: 1 } }).toArray();
    return rows.map((r) => ({ id: r._id, anchor: JSON.parse(r.anchor) }));
  }

  async placeComment(commentId: string, location: CodeLocation): Promise<void> {
    // Only while its places are still unknown: a comment never loses places it already has. Its
    // files then find it too.
    await this.tx(async (s) => {
      const placed = await this.c.comment.findOneAndUpdate({ _id: commentId, "code_location.source": "none" }, { $set: { code_location: location } }, { session: s, projection: { project_id: 1 } });
      if (placed) await this.addWords(s, commentId, placed.project_id, laterWords(filesOf(location).join(" ")), false);
    });
  }

  async fillSearchWords(): Promise<void> {
    let after = "";
    for (;;) {
      const comments = await this.c.comment
        .find({ _id: { $gt: after } }, { projection: { _id: 1, project_id: 1, title: 1, text: 1, plain_name: 1, page_path: 1, code_location: 1 } })
        .sort({ _id: 1 })
        .limit(REGROUP_SLICE)
        .toArray();
      if (comments.length === 0) return;
      after = comments[comments.length - 1]!._id;
      const indexed = new Set(await this.c.comment_word.distinct("comment_id", { comment_id: { $in: comments.map((c) => c._id) } }));
      const waiting = comments.filter((c) => !indexed.has(c._id));
      const lines = waiting.length === 0 ? [] : await this.c.event.find({ comment_id: { $in: waiting.map((c) => c._id) }, text: { $ne: null } }, { projection: { comment_id: 1, text: 1 } }).toArray();
      for (const c of waiting) {
        const words = new Map(commentWords({ title: c.title, text: c.text, plainName: c.plain_name, pagePath: c.page_path, codeLocation: c.code_location }).map((w) => [w.word, w]));
        for (const line of lines) if (line.comment_id === c._id) for (const w of laterWords(line.text ?? "")) if (!words.has(w.word)) words.set(w.word, w);
        await this.addWords(undefined, c._id, c.project_id, [...words.values()], false);
      }
      if (comments.length < REGROUP_SLICE) return;
    }
  }

  async projectWords(projectKey: string): Promise<string[]> {
    const project = await this.c.project.findOne({ key: projectKey }, { projection: { _id: 1 } });
    return project ? ((await this.c.comment_word.distinct("word", { project_id: project._id })) as string[]) : [];
  }

  // ---------- Deploys (design.md 12.3, M3 step 8) ----------

  async environmentState(projectId: string, name: DeployedEnvironment): Promise<EnvironmentStanding> {
    const env = await this.c.environment.findOne({ project_id: projectId, name });
    if (!env) return { liveCommit: null, liveSince: null, waitingFixes: [] };
    const fixes = await this.c.comment
      .aggregate<{ _id: string }>([{ $match: { environment_id: env._id, status: "fixed", fix_commit: { $ne: null } } }, { $group: { _id: "$fix_commit" } }, { $limit: 1000 }])
      .toArray();
    return { liveCommit: env.live_commit, liveSince: env.live_since, waitingFixes: fixes.map((f) => f._id) };
  }

  async recordDeploy(projectId: string, name: DeployedEnvironment, input: NewDeploy, actor: Actor): Promise<void> {
    await this.tx(async (s) => {
      // Made the first time it is used, as when a comment is made on it.
      const env = await this.environment(s, projectId, name);
      await this.c.environment.updateOne({ _id: env }, { $set: { live_commit: input.commit, live_since: now() } }, { session: s });
      const deployId = randomUUID();
      await this.c.deploy.insertOne({ _id: deployId, environment_id: env, commit: input.commit, previous_commit: input.previous, by_person_id: actor.personId, by_key_id: actor.keyId, deployed_at: now() }, { session: s });
      // A commit keeps the first deploy that held it, so its comments say when it first went out.
      // A refusal by the unique rule would end the transaction, so those held already are left out first.
      const included = [...new Set([input.commit, ...input.included])];
      for (const slice of slices(included)) {
        const there = new Set(await this.c.deployed_commit.distinct("commit", { environment_id: env, commit: { $in: slice } }, { session: s }));
        const fresh = slice.filter((commit) => !there.has(commit));
        if (fresh.length) await this.c.deployed_commit.insertMany(fresh.map((commit) => ({ environment_id: env, commit, deploy_id: deployId })), { session: s });
      }
    });
  }

  async makeLive(projectId: string, name: DeployedEnvironment): Promise<number[]> {
    return this.tx(async (s, call) => {
      const env = await this.c.environment.findOne({ project_id: projectId, name }, { session: s, projection: { _id: 1 } });
      if (!env) return [];
      const fixed = await this.c.comment.find({ environment_id: env._id, status: "fixed", fix_commit: { $ne: null } }, { session: s, projection: { number: 1, fix_commit: 1 } }).sort({ number: 1 }).toArray();
      const live: number[] = [];
      for (const row of fixed) {
        if (!(await this.c.deployed_commit.findOne({ environment_id: env._id, commit: row.fix_commit! }, { session: s, projection: { _id: 1 } }))) continue;
        // Held, as a status change holds it.
        await this.hold(this.c.comment, { _id: row._id }, s, call);
        if (await this.liveIfShipped(s, row._id)) live.push(row.number);
      }
      return live;
    });
  }

  // ---------- Limits (design.md 9.5, M3 step 9) ----------

  async commentsSince(projectId: string, personId: string, since: Date): Promise<number> {
    return this.c.comment.countDocuments({ project_id: projectId, author_id: personId, created_at: { $gte: since } });
  }

  async waitingAt(projectId: string, files: string[], most: number): Promise<{ comments: WaitingForFix[]; total: number }> {
    if (files.length === 0) return { comments: [], total: 0 };
    const filter: Filter<CommentDoc> = {
      project_id: projectId,
      status: { $in: ["open", "in_progress", "reopened"] },
      $or: [{ "code_location.leading.file": { $in: files } }, { "code_location.drawn_at.file": { $in: files } }],
    };
    const [rows, total, key] = await Promise.all([
      this.c.comment.find(filter, { projection: { number: 1, status: 1, title: 1, plain_name: 1, code_location: 1 } }).sort({ number: 1 }).limit(most).toArray(),
      this.c.comment.countDocuments(filter),
      this.projectKeyOf(projectId),
    ]);
    const asked = new Set(files);
    return {
      comments: rows.map((r) => {
        const leading = r.code_location.leading?.file ?? null;
        return {
          number: formatNumber(key!, r.number),
          status: r.status as WaitingForFix["status"],
          title: r.title,
          plain_name: r.plain_name,
          file: leading !== null && asked.has(leading) ? leading : r.code_location.drawn_at!.file,
        };
      }),
      total,
    };
  }

  async hasClientComment(projectId: string, clientId: string): Promise<boolean> {
    return (await this.idByClient(projectId, clientId)) !== null;
  }

  async spaceUsed(projectId: string): Promise<number> {
    const [row] = await this.c.picture.aggregate<{ bytes: number }>([{ $match: { project_id: projectId, removed_at: null } }, { $group: { _id: null, bytes: { $sum: "$bytes" } } }]).toArray();
    // Images added to comments count too (D-156).
    const [extras] = await this.c.extra.aggregate<{ bytes: number }>([{ $match: { project_id: projectId, kind: "image" } }, { $group: { _id: null, bytes: { $sum: "$bytes" } } }]).toArray();
    return (row?.bytes ?? 0) + (extras?.bytes ?? 0);
  }

  async leaveOutScreen(commentId: string): Promise<void> {
    await this.c.comment.updateOne({ _id: commentId }, { $set: { screen_left_out: "no_space" } });
  }

  async expiredScreens(at: Date): Promise<{ id: string; storageKey: string }[]> {
    const found: { id: string; storageKey: string }[] = [];
    for (const project of await this.c.project.find({ fixed_pictures_keep_days: { $ne: null } }, { projection: { fixed_pictures_keep_days: 1 } }).toArray()) {
      const until = new Date(at.getTime() - project.fixed_pictures_keep_days! * 86_400_000);
      const screens = await this.c.picture.find({ project_id: project._id, kind: "screen", removed_at: null }, { projection: { comment_id: 1, storage_key: 1 } }).toArray();
      if (screens.length === 0) continue;
      const done = new Set(await this.c.comment.distinct("_id", { _id: { $in: screens.map((p) => p.comment_id) }, status: { $in: ["fixed", "live", "accepted"] } }));
      // Counted from when the fix was linked: the newest fix_linked line of the comment.
      const fixedAt = await this.c.event
        .aggregate<{ _id: string; at: Date }>([{ $match: { comment_id: { $in: [...done] }, type: "fix_linked" } }, { $group: { _id: "$comment_id", at: { $max: "$created_at" } } }])
        .toArray();
      const old = new Set(fixedAt.filter((f) => f.at < until).map((f) => f._id));
      for (const p of screens) if (old.has(p.comment_id) && found.length < 1000) found.push({ id: p._id, storageKey: p.storage_key });
    }
    return found;
  }

  async removePicture(id: string): Promise<void> {
    await this.c.picture.updateOne({ _id: id, removed_at: null }, { $set: { removed_at: now() } });
  }

  close(): Promise<void> {
    return this.closeConnection();
  }

  private async idByClient(projectId: string, clientId: string): Promise<string | null> {
    const row = await this.c.comment.findOne({ project_id: projectId, client_id: clientId }, { projection: { _id: 1 } });
    return row?._id ?? null;
  }

  private async byId(id: string): Promise<Comment | null> {
    const c = await this.c.comment.findOne({ _id: id });
    if (!c) return null;
    const [projectKey, env, all, events, extras] = await Promise.all([
      this.projectKeyOf(c.project_id),
      this.c.environment.findOne({ _id: c.environment_id }, { projection: { name: 1 } }),
      this.c.picture.find({ comment_id: id }).sort({ kind: 1 }).toArray(),
      this.c.event.find({ comment_id: id }).sort({ seq: 1 }).toArray(),
      this.c.extra.find({ comment_id: id }).sort({ created_at: 1, _id: 1 }).toArray(),
    ]);
    const people = await this.peopleById([c.author_id, c.claimed_by, c.passed_to ?? null, ...extras.map((x) => x.added_by), ...events.flatMap((e) => [e.actor_person_id, e.to_person_id ?? null])]);
    const nameOf = (personId: string | null) => (personId === null ? null : (people.get(personId)?.name ?? null));
    const pictures = all.filter((p) => p.removed_at === null);
    const removed = all.some((p) => p.kind === "screen" && p.removed_at !== null);
    const thread = events.map((e): ThreadEvent => {
      const by = shownName(nameOf(e.actor_person_id), e.actor_key_id);
      return {
        type: e.type,
        by: by === null ? null : { name: by },
        text: e.text,
        from_status: e.from_status as ThreadEvent["from_status"],
        to_status: e.to_status as ThreadEvent["to_status"],
        commit: e.commit,
        to: e.to_person_id ? { name: nameOf(e.to_person_id) ?? "someone" } : null,
        at: e.created_at.toISOString(),
      };
    });
    const claimer = shownName(nameOf(c.claimed_by), c.claimed_key_id);
    return {
      number: formatNumber(projectKey!, c.number),
      project: projectKey!,
      kind: c.kind,
      status: c.status,
      title: c.title,
      text: c.text,
      author: { name: shownName(nameOf(c.author_id), c.author_key_id)! },
      environment: env!.name as EnvironmentName,
      commit: c.commit,
      changed: c.changed,
      page: { url: c.page_url, title: c.page_title, viewport: JSON.parse(c.viewport), browser: c.browser },
      app_context: JSON.parse(c.app_context),
      anchor: JSON.parse(c.anchor),
      plain_name: c.plain_name,
      code_location: c.code_location,
      requests: JSON.parse(c.requests),
      errors: JSON.parse(c.errors),
      steps: JSON.parse(c.steps),
      pictures: pictures.map((p): Picture => ({ id: p._id, kind: p.kind, width: p.width, height: p.height, bytes: p.bytes, mixed: p.mixed })),
      screen_left_out: removed ? "removed" : c.screen_left_out,
      claimed_by: claimer === null ? null : { name: claimer },
      passed_to: c.passed_to ? { name: nameOf(c.passed_to) ?? "someone" } : null,
      extras: extras.map((x): Extra => ({ id: x._id, kind: x.kind, url: x.url, label: x.label, width: x.width, height: x.height, by: { name: shownName(nameOf(x.added_by), x.added_key_id ?? null) ?? "someone" }, at: x.created_at.toISOString() })),
      fix_commit: c.fix_commit,
      thread,
      created_at: c.created_at.toISOString(),
      updated_at: c.updated_at.toISOString(),
    };
  }

  // The six default roles (access/permissions.ts) for a project that has none.
  private async addDefaultRoles(s: ClientSession, projectId: string): Promise<void> {
    const there = new Set(await this.c.role.distinct("name", { project_id: projectId }, { session: s }));
    const roles = DEFAULT_ROLES.filter((r) => !there.has(r.name)).map((r): RoleDoc => ({ _id: randomUUID(), project_id: projectId, key: r.key, name: r.name, permissions: [...r.permissions], created_at: now() }));
    if (roles.length) await this.c.role.insertMany(roles, { session: s });
  }
}

// A new project's settings that are not given: the SQL tables' defaults.
function newProjectDefaults() {
  return {
    next_comment_number: 1,
    comment_max_chars: DEFAULT_COMMENT_MAX_CHARS,
    comments_per_day: DEFAULT_COMMENTS_PER_DAY as number | null,
    space_limit_bytes: DEFAULT_SPACE_LIMIT_BYTES,
    fixed_pictures_keep_days: null as number | null,
    passes_most: null as number | null,
    extras_most: DEFAULT_EXTRAS_MOST,
    page_names: [] as PageName[],
    created_at: now(),
  };
}

// Which limits a settings change alters, named for the record of changes.
function limitsChanged(was: ProjectDoc, limits: ProjectLimits | undefined): (string | null)[] {
  if (!limits) return [];
  return [
    was.comments_per_day === limits.comments_per_day ? null : "comments a day",
    was.comment_max_chars === limits.comment_max_chars ? null : "comment length",
    was.space_limit_bytes === limits.space_limit_bytes ? null : "space",
    was.fixed_pictures_keep_days === limits.fixed_pictures_keep_days ? null : "days pictures are kept",
    (was.passes_most ?? null) === limits.passes_most ? null : "most passes",
    (was.extras_most ?? DEFAULT_EXTRAS_MOST) === limits.extras_most ? null : "most extras",
  ];
}

// Rolls back a password reset whose person was turned off after the link was made.
class ResetRefused extends Error {}
