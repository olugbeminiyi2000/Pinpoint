// The MongoDB store under test (D-133): a fresh database per test file on Pinpoint's own MongoDB
// (docker/, port 27018, a replica set of one, started with `npm run db:mongo:up`), and the
// situations no route makes, written in MongoDB's terms. The only test code besides the other
// *-under-test.ts files and test-database.ts that speaks to a database.
import crypto from "node:crypto";
import type { CommentStatus } from "@pinpointjs/shared";
import type { CommandFailedEvent, CommandStartedEvent, CommandSucceededEvent, Document } from "mongodb";
import { inject } from "vitest";
import { connectMongo, setUpMongo } from "../db/mongo";
import { MongoStore } from "../store/mongo-store";
import type { Arrange, StoreUnderTest } from "./store-under-test";
import { TEST_DATABASE_PREFIX } from "./test-databases-setup";

export const MONGO_URL = process.env.PINPOINT_TEST_MONGO_URL ?? "mongodb://127.0.0.1:27018/?directConnection=true";

const ago = (ms: number) => new Date(Date.now() - ms);

// The call id a command of the store's writes on a comment as it holds it, or null for any other
// command. The store holds with findAndModify (MongoStore.hold); an update is read the same way.
function holdingCall(command: Document): string | null {
  const set = (change: unknown) => ((change as { $set?: { held_by?: unknown } } | undefined)?.$set?.held_by);
  const by = command.findAndModify === "comment" ? set(command.update) : command.update === "comment" ? set((command.updates as { u?: unknown }[] | undefined)?.[0]?.u) : undefined;
  return typeof by === "string" ? by : null;
}

export async function mongoUnderTest(): Promise<StoreUnderTest> {
  const runId = inject("testRunId");
  const name = `${TEST_DATABASE_PREFIX}${runId ? `${runId}_` : ""}${crypto.randomBytes(6).toString("hex")}`;
  const url = new URL(MONGO_URL);
  url.pathname = `/${name}`;
  let connection;
  try {
    // The driver reports each command, for holdComment below.
    connection = await connectMongo(url.toString(), 20, { monitorCommands: true });
  } catch (error) {
    throw new Error(`Pinpoint: cannot reach the tests' MongoDB at ${url.host} (${(error as Error).message}). Start it with "npm run db:mongo:up".`);
  }
  const { client, db } = connection;
  await setUpMongo(db);
  const store = new MongoStore(client, db, connection.close);
  // Any document, as the arrangements below change fields of every kind.
  const c = (collection: string) => db.collection<{ _id: string; [field: string]: unknown }>(collection);
  const projectId = async (key: string) => (await c("project").findOne({ key }))!._id as string;

  const arrange: Arrange = {
    async keyHash(keyId) {
      return (await c("access_key").findOne({ _id: keyId }))!.token_hash as string;
    },
    async widgetTokens(personId) {
      return (await c("widget_token").find({ person_id: personId }).toArray()).map((t) => ({ token_hash: t.token_hash as string, origin: t.origin as string }));
    },
    async sessionHashes() {
      return (await c("session").find().toArray()).map((s) => s.token_hash as string);
    },
    async setPasswordHash(email, hash) {
      await c("person").updateOne({ email }, { $set: { password_hash: hash } });
    },
    async expireSession(tokenHash) {
      await c("session").updateOne({ token_hash: tokenHash }, { $set: { expires_at: ago(1000) } });
    },
    async expireInvite(tokenHash) {
      await c("invite").updateOne({ token_hash: tokenHash }, { $set: { expires_at: ago(1000) } });
    },
    async turnOffPerson(personId) {
      await c("person").updateOne({ _id: personId }, { $set: { disabled_at: new Date() } });
    },
    async unmakeOwner(personId) {
      await c("person").updateOne({ _id: personId }, { $set: { owner: false } });
    },
    async dropMembership(personId) {
      await c("membership").deleteMany({ person_id: personId });
    },
    async keyUsedAgo(keyId, minutes) {
      await c("access_key").updateOne({ _id: keyId }, { $set: { last_used_at: ago(minutes * 60_000) } });
    },
    async forgetKeyRole(keyId) {
      await c("access_key").updateOne({ _id: keyId }, { $set: { role_id: null } });
    },
    async deleteRoles(projectKey, roleKey) {
      await c("role").deleteMany({ project_id: await projectId(projectKey), ...(roleKey === undefined ? {} : { key: roleKey }) });
    },
    async forgetPageGroups(projectKey) {
      // As a comment made before groups were kept: no field at all.
      await c("comment").updateMany({ project_id: await projectId(projectKey) }, { $unset: { page_group: "" } });
    },
    async forgetSearchWords(projectKey) {
      await c("comment_word").deleteMany({ project_id: await projectId(projectKey) });
    },
    async setStatus(projectKey, number, status: CommentStatus) {
      await c("comment").updateOne({ project_id: await projectId(projectKey), number }, { $set: { status } });
    },
    async holdComment(projectKey, number) {
      // Another transaction holds the comment, as the store does, until released. A change that
      // meets it is turned away (error 112, a write conflict) and asks again. The driver reports
      // each command the store sends and each refusal it gets back, so the changes turned away are
      // counted by the call id each tried to write. MongoDB's own profiler would say the same, but
      // Atlas's free cluster does not allow it (D-138).
      const holder = client.startSession();
      holder.startTransaction();
      const own = `hold-${crypto.randomUUID()}`;
      const trying = new Map<number, string>();
      const turned = new Set<string>();
      const started = (e: CommandStartedEvent) => {
        const by = holdingCall(e.command);
        if (by !== null && by !== own) trying.set(e.requestId, by);
      };
      const failed = (e: CommandFailedEvent) => {
        const by = trying.get(e.requestId);
        trying.delete(e.requestId);
        if (by !== undefined && (e.failure as { code?: unknown }).code === 112) turned.add(by);
      };
      const succeeded = (e: CommandSucceededEvent) => trying.delete(e.requestId);
      client.on("commandStarted", started).on("commandFailed", failed).on("commandSucceeded", succeeded);
      const stopWatching = () => {
        client.off("commandStarted", started).off("commandFailed", failed).off("commandSucceeded", succeeded);
      };
      await c("comment").updateOne({ project_id: await projectId(projectKey), number }, { $set: { held_by: own } }, { session: holder });
      return {
        async waiting(count) {
          for (let waited = 0; turned.size < count; waited += 50) {
            if (waited > 10_000) throw new Error(`${count} changes never all waited on the comment (${turned.size} did)`);
            await new Promise((done) => setTimeout(done, 50));
          }
        },
        async release() {
          stopWatching();
          await holder.commitTransaction();
          await holder.endSession();
        },
      };
    },
    async warmUp(calls) {
      // Each call at the same moment takes a connection of its own, opening those missing.
      await Promise.all(Array.from({ length: calls }, () => db.command({ ping: 1 })));
    },
  };

  return {
    kind: "mongodb",
    store,
    arrange,
    drop: async () => {
      await db.dropDatabase();
      await store.close();
    },
  };
}
