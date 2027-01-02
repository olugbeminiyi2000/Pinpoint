import { randomUUID } from "node:crypto";
import { MongoClient, MongoError, MongoServerError, type ClientSession, type Db, type IndexDescription, type MongoClientOptions } from "mongodb";

export const MONGO_DATA_VERSION = 2;

export type Mongo = { client: MongoClient; db: Db; close: () => Promise<void> };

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

export const COLLECTIONS: Record<string, IndexDescription[]> = {
  meta: [],
  project: [unique("project_key_unique", { key: 1 })],
  environment: [unique("environment_project_name", { project_id: 1, name: 1 })],
  person: [unique("person_email_unique", { email: 1 }), index("person_owner", { owner: 1 })],
  session: [unique("session_token_hash_unique", { token_hash: 1 }), index("session_person", { person_id: 1 })],
  password_reset: [unique("password_reset_token_hash_unique", { token_hash: 1 })],
  role: [
    unique("role_project_name", { project_id: 1, name: 1 }),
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

export async function setUpMongo(db: Db): Promise<void> {
  const there = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  for (const [name, indexes] of Object.entries(COLLECTIONS)) {
    if (!there.has(name)) {
      await db.createCollection(name).catch((error: unknown) => {
        if (!(error instanceof MongoServerError && error.code === 48)) throw error;
      });
    }
    if (indexes.length > 0) await db.collection(name).createIndexes(indexes);
  }
  const meta = db.collection<{ _id: string } & Record<string, unknown>>("meta");
  await meta.updateOne({ _id: "pinpoint" }, { $setOnInsert: { data_version: MONGO_DATA_VERSION, set_up_at: new Date() } }, { upsert: true });
  await upgrade(db);
  await meta.updateOne({ _id: "change_record" }, { $setOnInsert: { n: 0 } }, { upsert: true });
  await meta.updateOne({ _id: "first_owner" }, { $setOnInsert: { made_at: new Date() } }, { upsert: true });
}

async function upgrade(db: Db): Promise<void> {
  const meta = db.collection<{ _id: string; data_version?: number }>("meta");
  const held = await meta.findOne({ _id: "pinpoint" });
  if ((held?.data_version ?? 1) < 2) {
    await db.collection("role").updateMany({ key: { $in: ["admin", "developer", "reviewer"] } }, { $addToSet: { permissions: "pass_on" } });
    await meta.updateOne({ _id: "pinpoint", data_version: { $lt: 2 } }, { $set: { data_version: 2 } });
  }
}

const GIVE_UP_MS = 60_000;

export type Work<T> = (session: ClientSession, call: string) => Promise<T>;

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
      if (error instanceof MongoError && error.hasErrorLabel("UnknownTransactionCommitResult") && tries < 5) continue;
      throw error;
    }
  }
}

export function turnedAway(error: unknown): boolean {
  return error instanceof MongoError && error.hasErrorLabel("TransientTransactionError");
}

export function brokenUnique(error: unknown): string | null {
  if (!(error instanceof MongoServerError) || error.code !== 11000) return null;
  return /index: (\S+) dup key/.exec(error.message)?.[1] ?? "";
}
