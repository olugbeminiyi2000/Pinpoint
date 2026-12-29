// The picture storage the tests keep pictures in (M3 step 14, D-137): a fresh folder, or, when
// PINPOINT_TEST_PICTURES=s3, a fresh part of a bucket on the tests' MinIO (docker/, port 9010,
// npm run db:minio:up), or on a real storage named by PINPOINT_TEST_S3_* (npm run test:account). The tests that save and show pictures take it from here, so one round
// runs them on a bucket: PINPOINT_TEST_PICTURES=s3 npx vitest run packages/server packages/cli packages/mcp.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CreateBucketCommand, DeleteObjectsCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { DiskStorage } from "../pictures/disk-storage";
import { s3Client, type PictureSetting } from "../pictures/open-pictures";
import type { PictureStorage } from "../pictures/picture-storage";
import { S3Storage } from "../pictures/s3-storage";

export const PICTURE_KINDS = ["folder", "s3"] as const;
export type PictureKind = (typeof PICTURE_KINDS)[number];

export const TEST_BUCKET = process.env.PINPOINT_TEST_BUCKET ?? "pinpoint-test";
// The tests' MinIO, as docker/docker-compose.yml starts it, unless the settings name another storage.
export const TEST_S3_URL = process.env.PINPOINT_TEST_S3_URL ?? "http://127.0.0.1:9010";
export const TEST_S3: Extract<PictureSetting, { kind: "bucket" }> = {
  kind: "bucket",
  bucket: TEST_BUCKET,
  prefix: "",
  endpoint: TEST_S3_URL,
  region: process.env.PINPOINT_TEST_S3_REGION ?? "us-east-1",
  keys: { accessKeyId: process.env.PINPOINT_TEST_S3_KEY ?? "pinpoint", secretAccessKey: process.env.PINPOINT_TEST_S3_SECRET ?? "pinpoint-test-1" },
};

export function pictureKind(): PictureKind {
  const asked = process.env.PINPOINT_TEST_PICTURES ?? "folder";
  const kind = PICTURE_KINDS.find((k) => k === asked);
  if (!kind) throw new Error(`PINPOINT_TEST_PICTURES "${asked}" is not a picture storage the tests know: ${PICTURE_KINDS.join(", ")}.`);
  return kind;
}

export type PicturesUnderTest = { kind: PictureKind; storage: PictureStorage; drop: () => Promise<void> };

// The tests' bucket, made once if it is not there. A real storage's bucket may have been made in
// its own console, which may answer a second making in words of its own: it is there if it lists.
export async function testBucket(): Promise<void> {
  const client = s3Client(TEST_S3);
  try {
    await client.send(new CreateBucketCommand({ Bucket: TEST_BUCKET }));
  } catch (error) {
    const name = (error as { name?: string }).name;
    if (name === "BucketAlreadyOwnedByYou" || name === "BucketAlreadyExists") return;
    try {
      await client.send(new ListObjectsV2Command({ Bucket: TEST_BUCKET, MaxKeys: 1 }));
      return;
    } catch {
      const local = /^http:\/\/127\.0\.0\.1:9010\/?$/.test(TEST_S3_URL);
      throw new Error(`Pinpoint: cannot use the tests' bucket "${TEST_BUCKET}" at ${new URL(TEST_S3_URL).host} (${(error as Error).message}).${local ? ' Start the tests\' MinIO with "npm run db:minio:up".' : ""}`);
    }
  } finally {
    client.destroy();
  }
}

// Everything under a part of the tests' bucket, deleted.
export async function emptyPart(prefix: string): Promise<void> {
  const client = s3Client(TEST_S3);
  try {
    for (;;) {
      const listed = await client.send(new ListObjectsV2Command({ Bucket: TEST_BUCKET, Prefix: prefix }));
      const keys = (listed.Contents ?? []).map((o) => ({ Key: o.Key! }));
      if (keys.length === 0) return;
      await client.send(new DeleteObjectsCommand({ Bucket: TEST_BUCKET, Delete: { Objects: keys } }));
    }
  } finally {
    client.destroy();
  }
}

export async function freshPictures(): Promise<PicturesUnderTest> {
  if (pictureKind() === "folder") {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-pictures-"));
    return { kind: "folder", storage: new DiskStorage(dir), drop: async () => fs.rmSync(dir, { recursive: true, force: true }) };
  }
  await testBucket();
  const prefix = `test-${crypto.randomBytes(6).toString("hex")}/`;
  const client = s3Client(TEST_S3);
  return {
    kind: "s3",
    storage: new S3Storage(client, TEST_BUCKET, prefix),
    drop: async () => {
      await emptyPart(prefix);
      client.destroy();
    },
  };
}
