// The start check on MongoDB (D-130, D-133): which database the server is connected to, and whether
// it does what the MongoDB store relies on, each tried on Pinpoint's own collections inside
// transactions it then cancels. Pinpoint is tested on MongoDB itself. Others speak MongoDB's
// language with engines of their own (FerretDB, Amazon DocumentDB, Azure Cosmos DB); none has had a
// round, so each is named and checked like any other database.
import { randomUUID } from "node:crypto";
import { MongoServerError, type Db, type MongoClient } from "mongodb";
import { brokenUnique, inTransaction, turnedAway } from "../db/mongo";
import type { DatabaseCheck, DatabaseGroup } from "./store";

// The oldest MongoDB with everything the store uses: transactions of any size (4.2).
const LEAST = [4, 2];

export type MongoIdentity = { name: string; version: string; group: DatabaseGroup; tooOld: string | null };

// Which program the database's build information and address name, and whether Pinpoint was tested on it.
export function identifyMongo(build: { version?: unknown; ferretdb?: unknown; ferretdbVersion?: unknown }, hosts: string[]): MongoIdentity {
  const version = typeof build.version === "string" ? build.version : "";
  const found = (name: string, said = version): MongoIdentity => ({ name, version: said, group: "not tested", tooOld: null });
  if (build.ferretdb !== undefined || build.ferretdbVersion !== undefined) {
    const own = build.ferretdbVersion ?? (build.ferretdb as { version?: unknown } | undefined)?.version;
    return found("FerretDB", typeof own === "string" ? own.replace(/^v/, "") : version);
  }
  if (hosts.some((h) => /\.docdb(-elastic)?\.amazonaws\.com/i.test(h))) return found("Amazon DocumentDB");
  if (hosts.some((h) => /\.(mongo\.)?cosmos\.azure\.com/i.test(h))) return found("Azure Cosmos DB");
  if (!/^\d+(\.\d+)+/.test(version)) return found("A database speaking MongoDB's language");
  if (!atLeast(version, LEAST)) return { name: "MongoDB", version, group: "tested", tooOld: `the version: MongoDB ${LEAST.join(".")} or later is needed, and this is ${version}.` };
  return { name: "MongoDB", version, group: "tested", tooOld: null };
}

function atLeast(version: string, least: readonly number[]): boolean {
  const parts = version.split(".").map((p) => parseInt(p, 10));
  for (let i = 0; i < least.length; i++) {
    const part = parts[i] ?? 0;
    if (part !== least[i]) return part > least[i]!;
  }
  return true;
}

export async function identifyMongoDatabase(client: MongoClient, db: Db): Promise<MongoIdentity> {
  const build = await db.admin().command({ buildInfo: 1 });
  return identifyMongo(build, client.options.hosts.map((h) => h.toString()));
}

// The whole check: which database, then each thing the store relies on. Each try leaves nothing
// behind. Without transactions the rest are not tried, since each needs one.
export async function checkMongo(client: MongoClient, db: Db): Promise<DatabaseCheck> {
  const { tooOld, ...who } = await identifyMongoDatabase(client, db);
  if (tooOld) return { ...who, missing: [tooOld] };
  const cancels = await transactionsCancel(client, db);
  if (cancels) return { ...who, missing: [cancels] };
  const missing: string[] = [];
  for (const tried of [() => uniqueRulesHold(client, db), () => heldDocumentsTurnAway(client, db)]) {
    const gap = await tried();
    if (gap) missing.push(gap);
  }
  return { ...who, missing };
}

class Cancel extends Error {}

// Runs the work in a transaction and cancels it; answers what the work answered.
async function cancelled<T>(client: MongoClient, work: Parameters<typeof inTransaction<T>>[1]): Promise<T> {
  let answer!: T;
  await inTransaction(client, async (s, call) => {
    answer = await work(s, call);
    throw new Cancel();
  }).catch((error: unknown) => {
    if (!(error instanceof Cancel)) throw error;
  });
  return answer;
}

// A change cancelled leaves nothing: comments are never half saved. MongoDB does transactions only
// on a replica set or a sharded cluster.
async function transactionsCancel(client: MongoClient, db: Db): Promise<string | null> {
  const meta = db.collection<{ _id: string }>("meta");
  const id = `check-${randomUUID()}`;
  try {
    await cancelled(client, (s) => meta.insertOne({ _id: id }, { session: s }));
  } catch (error) {
    if (error instanceof MongoServerError && (error.code === 20 || /replica set/i.test(error.message))) {
      return "transactions: MongoDB does them only on a replica set or a sharded cluster, and this is a single server. Atlas always runs a replica set; a MongoDB of your own can be started as a replica set of one (docker/docker-compose.yml shows how).";
    }
    return `transactions: one could not be made (${(error as Error).message}).`;
  }
  if (await meta.findOne({ _id: id })) {
    await meta.deleteOne({ _id: id });
    return "transactions: a cancelled change was kept.";
  }
  return null;
}

// Two projects with one key are refused: the unique rules are in place.
async function uniqueRulesHold(client: MongoClient, db: Db): Promise<string | null> {
  const project = db.collection<{ _id: string; key: string }>("project");
  const key = `check-${randomUUID()}`;
  try {
    await cancelled(client, async (s) => {
      await project.insertOne({ _id: randomUUID(), key }, { session: s });
      await project.insertOne({ _id: randomUUID(), key }, { session: s });
    });
  } catch (error) {
    if (brokenUnique(error) === "project_key_unique") return null;
    throw error;
  }
  return "unique rules: two projects with one key were both taken, so the same comment could be saved twice.";
}

// A document one change holds turns a second change away until the first ends, so two claims at
// the same moment cannot both win.
async function heldDocumentsTurnAway(client: MongoClient, db: Db): Promise<string | null> {
  const meta = db.collection<{ _id: string; held_by?: string }>("meta");
  const first = client.startSession();
  const second = client.startSession();
  try {
    first.startTransaction();
    await meta.updateOne({ _id: "first_owner" }, { $set: { held_by: `check-${randomUUID()}` } }, { session: first });
    second.startTransaction();
    try {
      await meta.updateOne({ _id: "first_owner" }, { $set: { held_by: `check-${randomUUID()}` } }, { session: second });
    } catch (error) {
      if (turnedAway(error)) return null;
      throw error;
    }
    return "holding: a document one change held was changed by another at the same moment.";
  } finally {
    for (const s of [second, first]) {
      if (s.inTransaction()) await s.abortTransaction().catch(() => {});
      await s.endSession();
    }
  }
}
