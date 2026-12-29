// MongoDB, for the MongoDB store (design.md 9.2, D-076, D-133): connecting, setting up Pinpoint's
// collections, and running work in one transaction.
//
// The collections are the SQL tables (migrations/), one each, with the same field names: a row's
// `id` is the document's `_id`, and the unique rules are unique indexes of the same names, so a
// refusal names the same rule on every database. MongoDB compares text byte for byte, as Pinpoint's
// SQL tables do. Documents a person or an app wrote (app context, requests, errors, steps, anchor,
// viewport, a piece's tags) are kept as JSON text, since their keys may hold "." or "$", which
// MongoDB's own fields do not take well; the code places stay a document, as lists search them.
//
// MongoDB does transactions only on a replica set (Atlas always runs one). A change that meets a
// document another transaction has changed is turned away at once, not made to wait as on SQL;
// `inTransaction` asks again after a short pause that grows, so the second change runs after the
// first and reads what it left. To hold a document as SQL holds a row ("for update"), the store
// writes a new `held_by` into it: MongoDB counts only a write that changes something.
import { randomUUID } from "node:crypto";
import { MongoClient, MongoError, MongoServerError, type ClientSession, type Db, type IndexDescription, type MongoClientOptions } from "mongodb";

// Pinpoint's data version on MongoDB: raised when a later version changes what the collections
// hold, as a migration does on SQL. Data with a higher one is refused at start (store/open-store.ts, D-134).
// 2 (D-155): the roles every project started with that pass comments on hold `pass_on`.
export const MONGO_DATA_VERSION = 2;

export type Mongo = { client: MongoClient; db: Db; close: () => Promise<void> };

// The database is the one the address names (mongodb://host/pinpoint), "pinpoint" when it names none.
// `more` is for the tests, which ask the driver to report each command (mongo-under-test.ts).
export async function connectMongo(url: string, max = 20, more: MongoClientOptions = {}): Promise<Mongo> {
  const client = new MongoClient(url, { maxPoolSize: max, serverSelectionTimeoutMS: 10_000, appName: "pinpoint", ...more });
  await client.connect();
  const db = client.db(databaseName(url));
  return { client, db, close: () => client.close() };
}

export function databaseName(url: string): string {
  const path = /^mongodb(?:\+srv)?:\/\/[^/]*\/([^?]*)/.exec(url)?.[1];
  return path ? decodeURIComponent(path) : "pinpoint";
}

const unique = (name: string, key: Record<string, 1 | -1>, more: Partial<IndexDescription> = {}): IndexDescription => ({ name, key, unique: true, ...more });
const index = (name: string, key: Record<string, 1 | -1>): IndexDescription => ({ name, key });

// Every collection and its indexes: the SQL tables' unique rules and indexes, and those the
// store's own reads need where SQL followed a foreign key.
export const COLLECTIONS: Record<string, IndexDescription[]> = {
  meta: [],
  project: [unique("project_key_unique", { key: 1 })],
  environment: [unique("environment_project_name", { project_id: 1, name: 1 })],
  person: [unique("person_email_unique", { email: 1 }), index("person_owner", { owner: 1 })],
  session: [unique("session_token_hash_unique", { token_hash: 1 }), index("session_person", { person_id: 1 })],
  password_reset: [unique("password_reset_token_hash_unique", { token_hash: 1 })],
  role: [
    unique("role_project_name", { project_id: 1, name: 1 }),
    // Only roles with a key (the default ones): a project's own roles have none.
    unique("role_project_key", { project_id: 1, key: 1 }, { partialFilterExpression: { key: { $type: "string" } } }),
  ],
  membership: [unique("membership_project_person", { project_id: 1, person_id: 1 }), index("membership_person", { person_id: 1 }), index("membership_role", { role_id: 1 })],
  access_key: [unique("access_key_token_hash_unique", { token_hash: 1 }), index("access_key_project_person", { project_id: 1, person_id: 1 }), index("access_key_role", { role_id: 1 })],
  comment: [
    unique("comment_project_number", { project_id: 1, number: 1 }),
    unique("comment_project_client", { project_id: 1, client_id: 1 }),
    index("comment_environment_status", { environment_id: 1, status: 1 }),
    index("comment_project_author", { project_id: 1, author_id: 1, created_at: 1 }),
  ],
  // For you (D-175) finds the comments tagging a person by the person.
  event: [unique("event_comment_seq", { comment_id: 1, seq: 1 }), index("event_to_person", { to_person_id: 1, type: 1 })],
  picture: [unique("picture_comment_kind", { comment_id: 1, kind: 1 }), index("picture_project", { project_id: 1 })],
  extra: [index("extra_comment", { comment_id: 1, created_at: 1 }), index("extra_project", { project_id: 1 })],
  change_record: [index("change_record_project", { project_id: 1, _id: -1 })],
  invite: [unique("invite_token_hash_unique", { token_hash: 1 }), index("invite_project", { project_id: 1 }), index("invite_role", { role_id: 1 })],
  widget_token: [unique("widget_token_token_hash_unique", { token_hash: 1 }), index("widget_token_project_person", { project_id: 1, person_id: 1 })],
  build: [unique("build_project_commit", { project_id: 1, commit: 1 })],
  piece: [],
  build_file: [unique("build_file_build_id_file_code_pk", { build_id: 1, file_code: 1 }), index("build_file_piece", { project_id: 1, piece_fingerprint: 1 })],
  deploy: [index("deploy_environment", { environment_id: 1 })],
  deployed_commit: [unique("deployed_commit_environment_id_commit_pk", { environment_id: 1, commit: 1 })],
  comment_word: [unique("comment_word_comment_id_word_pk", { comment_id: 1, word: 1 }), index("comment_word_project_word", { project_id: 1, word: 1 })],
};

// Makes the collections and indexes that are missing, and the documents the store counts and holds
// with. Safe to run at every start, and by two servers starting at once.
export async function setUpMongo(db: Db): Promise<void> {
  const there = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  for (const [name, indexes] of Object.entries(COLLECTIONS)) {
    if (!there.has(name)) {
      await db.createCollection(name).catch((error: unknown) => {
        // Made by another server starting at the same moment.
        if (!(error instanceof MongoServerError && error.code === 48)) throw error;
      });
    }
    if (indexes.length > 0) await db.collection(name).createIndexes(indexes);
  }
  const meta = db.collection<{ _id: string } & Record<string, unknown>>("meta");
  await meta.updateOne({ _id: "pinpoint" }, { $setOnInsert: { data_version: MONGO_DATA_VERSION, set_up_at: new Date() } }, { upsert: true });
  await upgrade(db);
  // The record of changes is numbered from this counter; the first Owner's setup is held on its own document.
  await meta.updateOne({ _id: "change_record" }, { $setOnInsert: { n: 0 } }, { upsert: true });
  await meta.updateOne({ _id: "first_owner" }, { $setOnInsert: { made_at: new Date() } }, { upsert: true });
}

// Brings data from an earlier version up to this one, as the SQL migrations do. Each step can run
// twice (two servers starting at once) without harm.
async function upgrade(db: Db): Promise<void> {
  const meta = db.collection<{ _id: string; data_version?: number }>("meta");
  const held = await meta.findOne({ _id: "pinpoint" });
  if ((held?.data_version ?? 1) < 2) {
    await db.collection("role").updateMany({ key: { $in: ["admin", "developer", "reviewer"] } }, { $addToSet: { permissions: "pass_on" } });
    await meta.updateOne({ _id: "pinpoint", data_version: { $lt: 2 } }, { $set: { data_version: 2 } });
  }
}

// How long work keeps asking again when other changes keep turning it away; MongoDB ends a
// transaction after 60 s by itself.
const GIVE_UP_MS = 60_000;

export type Work<T> = (session: ClientSession, call: string) => Promise<T>;

// Runs the work in one transaction: all of it is kept, or none. When another change at the same
// moment turns it away, all of it runs again from the start, after a pause of up to 5 ms that
// doubles up to 100 ms, its length left to chance so those waiting do not keep meeting. Shorter
// pauses kept 23 comments waiting on one project busy asking, and slowed the one being saved
// (25 Dec). `call` is the same on every run: the id the work writes into what it holds.
export async function inTransaction<T>(client: MongoClient, work: Work<T>): Promise<T> {
  const call = randomUUID();
  const session = client.startSession();
  const started = Date.now();
  try {
    for (let attempt = 0; ; attempt++) {
      session.startTransaction({ readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } });
      try {
        const result = await work(session, call);
        await commit(session);
        return result;
      } catch (error) {
        if (session.inTransaction()) await session.abortTransaction().catch(() => {});
        if (!turnedAway(error) || Date.now() - started > GIVE_UP_MS) throw error;
        await new Promise((done) => setTimeout(done, Math.random() * Math.min(5 * 2 ** attempt, 100)));
      }
    }
  } finally {
    await session.endSession();
  }
}

async function commit(session: ClientSession): Promise<void> {
  for (let tries = 1; ; tries++) {
    try {
      return await session.commitTransaction();
    } catch (error) {
      // The answer was lost on the way: asking again is safe, MongoDB commits a transaction once.
      if (error instanceof MongoError && error.hasErrorLabel("UnknownTransactionCommitResult") && tries < 5) continue;
      throw error;
    }
  }
}

// Another change at the same moment held what the work needed: running it again is safe.
export function turnedAway(error: unknown): boolean {
  return error instanceof MongoError && error.hasErrorLabel("TransientTransactionError");
}

// The unique rule (index) a write broke, or null when it broke none.
export function brokenUnique(error: unknown): string | null {
  if (!(error instanceof MongoServerError) || error.code !== 11000) return null;
  return /index: (\S+) dup key/.exec(error.message)?.[1] ?? "";
}
