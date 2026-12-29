// Where the server keeps pictures, from its settings (M3 step 14, D-137), checked at start like the
// database (store/open-store.ts):
//
//   unset                                  a folder on this machine: PINPOINT_PICTURE_DIR
//   PINPOINT_PICTURE_BUCKET=s3://name      a bucket in any storage that speaks S3's language
//   PINPOINT_PICTURE_BUCKET=s3://name/pinpoint/   the same, under one part of the bucket
//
// For a bucket, the storage's own settings say the rest, under the names Amazon's tools use:
// AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY (or any other way Amazon's library finds keys, such
// as a server's own role on AWS), AWS_REGION, and AWS_ENDPOINT_URL_S3 (or AWS_ENDPOINT_URL) for a
// storage other than Amazon S3, such as https://<account>.r2.cloudflarestorage.com. A storage
// reached by its own address is spoken to with the bucket's name in the path, which every one of
// them takes; Amazon S3 itself with the name in the host, as Amazon asks.
//
// At start a small test file is written, read and deleted, so a bucket that is missing, keys
// it refuses or a folder that cannot be written are said in plain words before anyone's picture
// is lost. The words never hold the keys.
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { DiskStorage } from "./disk-storage";
import type { PictureStorage } from "./picture-storage";
import { S3Storage } from "./s3-storage";

export type PictureSetting =
  | { kind: "folder"; dir: string }
  | { kind: "bucket"; bucket: string; prefix: string; endpoint: string | null; region: string; keys: { accessKeyId: string; secretAccessKey: string; sessionToken?: string } | null };

export type OpenedPictures = { ok: true; storage: PictureStorage; line: string } | { ok: false; words: string };

const BUCKET_FORM = 'It takes s3:// and the bucket\'s name, and may add a part of the bucket after it, as in s3://my-pictures or s3://my-pictures/pinpoint/.';

// The setting for a bucket, read from the environment; null when pictures stay in the folder.
export function bucketSetting(env: NodeJS.ProcessEnv): PictureSetting | { refused: string } | null {
  const address = env.PINPOINT_PICTURE_BUCKET?.trim();
  if (!address) return null;
  const parts = /^s3:\/\/([^/?#]+)(?:\/([^?#]*))?$/i.exec(address);
  if (!parts) return { refused: `Pinpoint cannot tell which bucket PINPOINT_PICTURE_BUCKET names. ${BUCKET_FORM}` };
  const inside = (parts[2] ?? "").replace(/^\/+|\/+$/g, "");
  const keys = env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY ? { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY, ...(env.AWS_SESSION_TOKEN ? { sessionToken: env.AWS_SESSION_TOKEN } : {}) } : null;
  return {
    kind: "bucket",
    bucket: parts[1]!,
    prefix: inside ? `${inside}/` : "",
    endpoint: env.AWS_ENDPOINT_URL_S3?.trim() || env.AWS_ENDPOINT_URL?.trim() || null,
    region: env.AWS_REGION?.trim() || env.AWS_DEFAULT_REGION?.trim() || "us-east-1",
    keys,
  };
}

export async function openPictures(setting: PictureSetting): Promise<OpenedPictures> {
  return setting.kind === "folder" ? openFolder(setting.dir) : openBucket(setting);
}

async function openFolder(dir: string): Promise<OpenedPictures> {
  const probe = path.join(dir, `.pinpoint-start-check-${randomUUID()}`);
  try {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(probe, "pinpoint");
    await fs.rm(probe);
  } catch (error) {
    return { ok: false, words: `Pinpoint cannot keep pictures in the folder ${dir}: it could not write there (${(error as Error).message}). Choose another with PINPOINT_PICTURE_DIR, or let the server write in this one.` };
  }
  return { ok: true, storage: new DiskStorage(dir), line: `Pictures: in the folder ${dir}.` };
}

// Where a bucket is, for words: the storage's host, or Amazon S3 and its region.
function whereOf(setting: Extract<PictureSetting, { kind: "bucket" }>): string {
  if (!setting.endpoint) return `Amazon S3 (${setting.region})`;
  try {
    return new URL(setting.endpoint).host;
  } catch {
    return "the address in AWS_ENDPOINT_URL_S3";
  }
}

// A storage reached by its own address gets checksums only where S3 requires them: Amazon's library
// adds one to every upload by default since early 2025, and some storages that speak S3 refuse
// what they do not know (D-142). Amazon S3 itself keeps the library's default.
export function s3Client(setting: Extract<PictureSetting, { kind: "bucket" }>): S3Client {
  return new S3Client({
    region: setting.region,
    ...(setting.endpoint
      ? { endpoint: setting.endpoint, forcePathStyle: true, requestChecksumCalculation: "WHEN_REQUIRED", responseChecksumValidation: "WHEN_REQUIRED" }
      : {}),
    ...(setting.keys ? { credentials: setting.keys } : {}),
  });
}

// What went wrong with the bucket, in plain words.
export function bucketWords(setting: Extract<PictureSetting, { kind: "bucket" }>, error: unknown): string {
  const e = error as { name?: string; code?: string; message?: string; $metadata?: { httpStatusCode?: number } };
  const name = e.name ?? "";
  const said = e.message ?? String(error);
  const start = `Pinpoint cannot keep pictures in the bucket "${setting.bucket}" at ${whereOf(setting)}:`;
  if (name === "NoSuchBucket") return `${start} there is no bucket of that name there. Make it first, or name another in PINPOINT_PICTURE_BUCKET.`;
  if (["InvalidAccessKeyId", "SignatureDoesNotMatch", "AccessDenied", "Forbidden", "InvalidToken", "ExpiredToken"].includes(name) || e.$metadata?.httpStatusCode === 403) {
    return `${start} it refused Pinpoint's keys (${name || said}). Check AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY, and that they may read, write and delete in this bucket.`;
  }
  if (name === "CredentialsProviderError") return `${start} no keys were found. Set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY.`;
  if (/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|ECONNRESET|getaddrinfo|socket hang up/i.test(`${e.code ?? ""} ${said}`) || name === "TimeoutError") {
    return `${start} it cannot be reached (${said}). Check AWS_ENDPOINT_URL_S3, and that the storage is running.`;
  }
  return `${start} ${said}`;
}

async function openBucket(setting: Extract<PictureSetting, { kind: "bucket" }>): Promise<OpenedPictures> {
  const client = s3Client(setting);
  const Key = `${setting.prefix}.pinpoint-start-check-${randomUUID()}`;
  const body = new TextEncoder().encode(`pinpoint ${Key}`);
  try {
    await client.send(new PutObjectCommand({ Bucket: setting.bucket, Key, Body: body }));
    await client.send(new GetObjectCommand({ Bucket: setting.bucket, Key }));
    await client.send(new DeleteObjectCommand({ Bucket: setting.bucket, Key }));
  } catch (error) {
    client.destroy();
    return { ok: false, words: bucketWords(setting, error) };
  }
  const part = setting.prefix ? `, under ${setting.prefix}` : "";
  return { ok: true, storage: new S3Storage(client, setting.bucket, setting.prefix), line: `Pictures: in the bucket "${setting.bucket}"${part} at ${whereOf(setting)}.` };
}
