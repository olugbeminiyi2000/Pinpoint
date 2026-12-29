// The store the server's tests run on (M3 step 10, D-124). Every route test talks to a `Store`
// only, so the same tests are the suite every store must pass (design.md 9.2, D-076): which store
// is set by PINPOINT_TEST_STORE, Postgres when it is not set. `npm run test:stores` runs the suite
// once for each kind in STORE_KINDS.
//
// A few situations no route makes (an invite past its time, a person turned off by hand, a comment
// held busy so two claims meet at it) are set up through `arrange`, which each store writes in its
// own terms. A test never reaches past these to a database itself; suite-is-neutral.test.ts checks
// that.
import type { CommentStatus } from "@pinpointjs/shared";
import type { Store } from "../store/store";
import { mongoUnderTest } from "./mongo-under-test";
import { mssqlUnderTest } from "./mssql-under-test";
import { mysqlUnderTest } from "./mysql-under-test";
import { postgresUnderTest } from "./postgres-under-test";
import { sqliteUnderTest } from "./sqlite-under-test";

// The pictures the tests keep, for the command line's and the MCP server's tests too (D-137).
export { freshPictures, type PicturesUnderTest } from "./pictures-under-test";

export const STORE_KINDS = ["postgres", "sqlite", "mysql", "tidb", "mssql", "mongodb"] as const;
export type StoreKind = (typeof STORE_KINDS)[number];

export type Arrange = {
  // What a store keeps, read back: secrets are kept only as hashes.
  keyHash(keyId: string): Promise<string>;
  widgetTokens(personId: string): Promise<{ token_hash: string; origin: string }[]>;
  sessionHashes(): Promise<string[]>;
  // Situations no route makes.
  setPasswordHash(email: string, hash: string | null): Promise<void>;
  expireSession(tokenHash: string): Promise<void>;
  expireInvite(tokenHash: string): Promise<void>;
  turnOffPerson(personId: string): Promise<void>;
  unmakeOwner(personId: string): Promise<void>;
  // Taking someone off a project without the route, which would also turn their keys off.
  dropMembership(personId: string): Promise<void>;
  // A key last used this many minutes ago: its use is written at most once a minute.
  keyUsedAgo(keyId: string, minutes: number): Promise<void>;
  // A key whose role row went away some other way.
  forgetKeyRole(keyId: string): Promise<void>;
  // A project's roles taken away (or one of them), as a project made before roles had none.
  deleteRoles(projectKey: string, roleKey?: string): Promise<void>;
  // A project's comments as they were before page groups were kept (D-150).
  forgetPageGroups(projectKey: string): Promise<void>;
  // A project's comments as they were before the word index was kept (D-151).
  forgetSearchWords(projectKey: string): Promise<void>;
  // A status no action reaches yet (reopened comes with accepting, 12.1).
  setStatus(projectKey: string, number: number, status: CommentStatus): Promise<void>;
  // The comment held busy by someone else, so changes arriving now must wait for it: `waiting(n)`
  // resolves once n of them wait, `release()` lets it go.
  holdComment(projectKey: string, number: number): Promise<{ waiting(count: number): Promise<void>; release(): Promise<void> }>;
  // Ready for many calls at once, so none waits for the store to open a way in.
  warmUp(calls: number): Promise<void>;
};

export type StoreUnderTest = { kind: StoreKind; store: Store; arrange: Arrange; drop: () => Promise<void> };

export function storeKind(): StoreKind {
  const asked = process.env.PINPOINT_TEST_STORE ?? "postgres";
  const kind = STORE_KINDS.find((k) => k === asked);
  if (!kind) throw new Error(`PINPOINT_TEST_STORE "${asked}" is not a store the tests know: ${STORE_KINDS.join(", ")}.`);
  return kind;
}

// A fresh, empty store for one test file, with Pinpoint's tables or collections made.
export async function freshStore(): Promise<StoreUnderTest> {
  switch (storeKind()) {
    case "postgres":
      return postgresUnderTest();
    case "sqlite":
      return sqliteUnderTest();
    case "mysql":
      return mysqlUnderTest();
    case "tidb":
      return mysqlUnderTest("tidb");
    case "mssql":
      return mssqlUnderTest();
    case "mongodb":
      return mongoUnderTest();
  }
}
