import type { CommentStatus } from "@pinpointjs/shared";
import type { Store } from "../store/store";
import { mongoUnderTest } from "./mongo-under-test";
import { mssqlUnderTest } from "./mssql-under-test";
import { mysqlUnderTest } from "./mysql-under-test";
import { postgresUnderTest } from "./postgres-under-test";
import { sqliteUnderTest } from "./sqlite-under-test";

export { freshPictures, type PicturesUnderTest } from "./pictures-under-test";

export const STORE_KINDS = ["postgres", "sqlite", "mysql", "tidb", "mssql", "mongodb"] as const;
export type StoreKind = (typeof STORE_KINDS)[number];

export type Arrange = {
  keyHash(keyId: string): Promise<string>;
  widgetTokens(personId: string): Promise<{ token_hash: string; origin: string }[]>;
  sessionHashes(): Promise<string[]>;
  setPasswordHash(email: string, hash: string | null): Promise<void>;
  expireSession(tokenHash: string): Promise<void>;
  expireInvite(tokenHash: string): Promise<void>;
  turnOffPerson(personId: string): Promise<void>;
  unmakeOwner(personId: string): Promise<void>;
  dropMembership(personId: string): Promise<void>;
  keyUsedAgo(keyId: string, minutes: number): Promise<void>;
  forgetKeyRole(keyId: string): Promise<void>;
  deleteRoles(projectKey: string, roleKey?: string): Promise<void>;
  forgetPageGroups(projectKey: string): Promise<void>;
  forgetSearchWords(projectKey: string): Promise<void>;
  setStatus(projectKey: string, number: number, status: CommentStatus): Promise<void>;
  holdComment(projectKey: string, number: number): Promise<{ waiting(count: number): Promise<void>; release(): Promise<void> }>;
  warmUp(calls: number): Promise<void>;
};

export type StoreUnderTest = { kind: StoreKind; store: Store; arrange: Arrange; drop: () => Promise<void> };

export function storeKind(): StoreKind {
  const asked = process.env.PINPOINT_TEST_STORE ?? "postgres";
  const kind = STORE_KINDS.find((k) => k === asked);
  if (!kind) throw new Error(`PINPOINT_TEST_STORE "${asked}" is not a store the tests know: ${STORE_KINDS.join(", ")}.`);
  return kind;
}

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
