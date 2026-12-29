// Picture storage (M3 step 14, D-137): what every storage does, on the one this round keeps pictures
// in (a folder, or the tests' MinIO when PINPOINT_TEST_PICTURES=s3); the bucket setting read from
// the environment; and the check at start, which says in plain words what is wrong before anyone's
// picture is lost.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GetObjectCommand, ListObjectsV2Command, PutObjectCommand } from "@aws-sdk/client-s3";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { emptyPart, freshPictures, pictureKind, TEST_BUCKET, TEST_S3, TEST_S3_URL, testBucket, type PicturesUnderTest } from "../../__tests__/pictures-under-test";
import { bucketSetting, bucketWords, openPictures, s3Client, type PictureSetting } from "../open-pictures";
import { S3Storage } from "../s3-storage";

const kind = pictureKind();
const later: (() => Promise<void>)[] = [];
afterAll(async () => {
  for (const undo of later.reverse()) await undo();
});

const key = (project = "sample", number = 12) => `${project}/${number}/${crypto.randomUUID()}.webp`;
const bytes = (text: string) => new TextEncoder().encode(text);

describe(`what every picture storage does (this round: ${kind})`, () => {
  let pics: PicturesUnderTest;
  beforeAll(async () => {
    pics = await freshPictures();
    later.push(() => pics.drop());
  });

  it("gives back what it was given, byte for byte, and nothing for a key it never had", async () => {
    const k = key();
    const picture = crypto.randomBytes(150_000);
    await pics.storage.save(k, picture);
    expect(Buffer.from((await pics.storage.read(k))!)).toEqual(picture);
    expect(await pics.storage.read(key())).toBeNull();
  });

  it("keeps the first picture when a key is saved again", async () => {
    const k = key();
    await pics.storage.save(k, bytes("first"));
    await pics.storage.save(k, bytes("second"));
    expect(new TextDecoder().decode((await pics.storage.read(k))!)).toBe("first");
  });

  it("removes a picture, and takes removing one that is not there as done", async () => {
    const k = key();
    await pics.storage.save(k, bytes("gone soon"));
    await pics.storage.remove(k);
    expect(await pics.storage.read(k)).toBeNull();
    await expect(pics.storage.remove(k)).resolves.toBeUndefined();
  });

  it("keeps pictures of different comments apart", async () => {
    const [a, b] = [key("sample", 1), key("other-app", 2)];
    await pics.storage.save(a, bytes("a"));
    await pics.storage.save(b, bytes("b"));
    expect(new TextDecoder().decode((await pics.storage.read(a))!)).toBe("a");
    expect(new TextDecoder().decode((await pics.storage.read(b))!)).toBe("b");
  });

  it.each(["../12/x.webp", "sample/12/../../secret.webp", "/etc/passwd", "sample/12/not-an-id.webp", "Sample/12/00000000-0000-0000-0000-000000000000.webp"])("refuses %j, a key the server never makes", async (bad) => {
    await expect(pics.storage.save(bad, bytes("x"))).rejects.toThrow(`Pinpoint: "${bad}" is not a picture key.`);
    await expect(pics.storage.read(bad)).rejects.toThrow("is not a picture key");
    await expect(pics.storage.remove(bad)).rejects.toThrow("is not a picture key");
  });
});

describe.runIf(kind === "s3")("a bucket's pictures", () => {
  it("are kept under the part of the bucket Pinpoint was given, as <part><project>/<number>/<id>.webp", async () => {
    const pics = await freshPictures();
    later.push(() => pics.drop());
    const k = key("sample", 7);
    await pics.storage.save(k, bytes("kept"));
    const client = s3Client(TEST_S3);
    const listed = await client.send(new ListObjectsV2Command({ Bucket: TEST_BUCKET }));
    client.destroy();
    expect((listed.Contents ?? []).map((o) => o.Key).filter((name) => name?.endsWith(k))).toEqual([expect.stringMatching(new RegExp(`^test-[0-9a-f]{12}/${k}$`))]);
  });
});

describe("the bucket setting", () => {
  it("is not set: pictures stay in the folder", () => {
    expect(bucketSetting({})).toBeNull();
    expect(bucketSetting({ PINPOINT_PICTURE_BUCKET: "  " })).toBeNull();
  });

  it("names a bucket, a part of it, and the storage's own settings, under Amazon's names", () => {
    expect(bucketSetting({ PINPOINT_PICTURE_BUCKET: "s3://team-pictures" })).toEqual({ kind: "bucket", bucket: "team-pictures", prefix: "", endpoint: null, region: "us-east-1", keys: null });
    expect(
      bucketSetting({
        PINPOINT_PICTURE_BUCKET: "s3://team-pictures/pinpoint//reviews/",
        AWS_ACCESS_KEY_ID: "id",
        AWS_SECRET_ACCESS_KEY: "secret",
        AWS_REGION: "auto",
        AWS_ENDPOINT_URL: "https://example.r2.cloudflarestorage.com",
      }),
    ).toEqual({ kind: "bucket", bucket: "team-pictures", prefix: "pinpoint//reviews/", endpoint: "https://example.r2.cloudflarestorage.com", region: "auto", keys: { accessKeyId: "id", secretAccessKey: "secret" } });
    // The S3 address wins over the one for every Amazon service; a session's token is passed on.
    expect(bucketSetting({ PINPOINT_PICTURE_BUCKET: "s3://b", AWS_ENDPOINT_URL: "https://all", AWS_ENDPOINT_URL_S3: "https://s3-only", AWS_DEFAULT_REGION: "eu-west-1", AWS_ACCESS_KEY_ID: "id", AWS_SECRET_ACCESS_KEY: "secret", AWS_SESSION_TOKEN: "t" })).toMatchObject({
      endpoint: "https://s3-only",
      region: "eu-west-1",
      keys: { accessKeyId: "id", secretAccessKey: "secret", sessionToken: "t" },
    });
  });

  // A storage reached by its own address takes the bucket's name in the path; Amazon S3 itself, in the host.
  it("puts the bucket's name in the path for a storage reached by its own address, and in the host for Amazon S3", async () => {
    const own = s3Client({ ...TEST_S3, endpoint: "https://storage.example.com" });
    const amazon = s3Client({ ...TEST_S3, endpoint: null });
    expect([own.config.forcePathStyle, amazon.config.forcePathStyle ?? false]).toEqual([true, false]);
    own.destroy();
    amazon.destroy();
  });

  // Some storages that speak S3 refuse the checksums Amazon's library adds to every upload by default
  // (D-142). The upload is stopped just before it would leave, and its headers read.
  it("asks no checksum of a storage reached by its own address, sending or reading, and keeps Amazon's default for Amazon S3", async () => {
    const headersOf = async (endpoint: string | null, command: PutObjectCommand | GetObjectCommand) => {
      const client = s3Client({ ...TEST_S3, endpoint });
      let seen: Record<string, string> = {};
      client.middlewareStack.add(
        () => async (args) => {
          seen = (args.request as { headers: Record<string, string> }).headers;
          throw new Error("stopped before sending");
        },
        { step: "finalizeRequest", priority: "low" },
      );
      await expect(client.send(command as PutObjectCommand)).rejects.toThrow("stopped before sending");
      client.destroy();
      return Object.keys(seen).filter((name) => /^x-amz-(checksum-|sdk-checksum-algorithm$)/i.test(name));
    };
    const upload = () => new PutObjectCommand({ Bucket: "b", Key: "k.webp", Body: Buffer.from("picture") });
    const read = () => new GetObjectCommand({ Bucket: "b", Key: "k.webp" });
    expect(await headersOf("https://storage.example.com", upload())).toEqual([]);
    expect(await headersOf("https://storage.example.com", read())).toEqual([]);
    expect((await headersOf(null, upload())).length).toBeGreaterThan(0);
    expect(await headersOf(null, read())).toEqual(["x-amz-checksum-mode"]);
  });

  it.each(["https://bucket.s3.amazonaws.com", "team-pictures", "s3://", "s3:///pinpoint"])("refuses %j, saying what it takes", (address) => {
    expect(bucketSetting({ PINPOINT_PICTURE_BUCKET: address })).toEqual({
      refused: "Pinpoint cannot tell which bucket PINPOINT_PICTURE_BUCKET names. It takes s3:// and the bucket's name, and may add a part of the bucket after it, as in s3://my-pictures or s3://my-pictures/pinpoint/.",
    });
  });
});

describe("checking the folder at start", () => {
  const base = path.join(os.tmpdir(), `pinpoint-open-pictures-${crypto.randomBytes(6).toString("hex")}`);
  afterAll(() => fs.rmSync(base, { recursive: true, force: true }));

  it("makes the folder, leaves nothing behind, and says where pictures go", async () => {
    const dir = path.join(base, "new", "pictures");
    const opened = await openPictures({ kind: "folder", dir });
    expect(opened).toMatchObject({ ok: true, line: `Pictures: in the folder ${dir}.` });
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it("refuses a folder it cannot write in", async () => {
    fs.mkdirSync(base, { recursive: true });
    const file = path.join(base, "a-file");
    fs.writeFileSync(file, "not a folder");
    const opened = await openPictures({ kind: "folder", dir: file });
    expect(opened).toMatchObject({ ok: false, words: expect.stringMatching(new RegExp(`^Pinpoint cannot keep pictures in the folder ${file.replace(/\\/g, "\\\\")}: it could not write there \\(.+\\)\\. Choose another with PINPOINT_PICTURE_DIR, or let the server write in this one\\.$`)) });
  });
});

describe("the words for what is wrong with a bucket", () => {
  const amazon: Extract<PictureSetting, { kind: "bucket" }> = { kind: "bucket", bucket: "team-pictures", prefix: "", endpoint: null, region: "eu-west-1", keys: null };
  const start = 'Pinpoint cannot keep pictures in the bucket "team-pictures" at Amazon S3 (eu-west-1):';
  it.each([
    [{ name: "NoSuchBucket" }, `${start} there is no bucket of that name there. Make it first, or name another in PINPOINT_PICTURE_BUCKET.`],
    [{ name: "InvalidAccessKeyId" }, `${start} it refused Pinpoint's keys (InvalidAccessKeyId). Check AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY, and that they may read, write and delete in this bucket.`],
    [{ name: "Unknown", message: "Forbidden", $metadata: { httpStatusCode: 403 } }, `${start} it refused Pinpoint's keys (Unknown). Check AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY, and that they may read, write and delete in this bucket.`],
    [{ name: "CredentialsProviderError", message: "Could not load credentials from any providers" }, `${start} no keys were found. Set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY.`],
    [{ name: "Error", code: "ENOTFOUND", message: "getaddrinfo ENOTFOUND storage.example.com" }, `${start} it cannot be reached (getaddrinfo ENOTFOUND storage.example.com). Check AWS_ENDPOINT_URL_S3, and that the storage is running.`],
    [{ name: "SlowDown", message: "Please reduce your request rate." }, `${start} Please reduce your request rate.`],
  ])("%j", (error, words) => {
    expect(bucketWords(amazon, error)).toBe(words);
  });

  it("names a storage other than Amazon by its host only", () => {
    expect(bucketWords({ ...amazon, endpoint: "https://user:secret@storage.example.com:9000/path" }, { name: "NoSuchBucket" })).toBe(
      'Pinpoint cannot keep pictures in the bucket "team-pictures" at storage.example.com:9000: there is no bucket of that name there. Make it first, or name another in PINPOINT_PICTURE_BUCKET.',
    );
  });
});

describe.runIf(kind === "s3")("checking a bucket at start, on the tests' bucket", () => {
  beforeAll(() => testBucket());

  it("writes, reads and deletes a test file, leaves nothing behind, and says where pictures go", async () => {
    const prefix = `open-${crypto.randomBytes(6).toString("hex")}/`;
    later.push(() => emptyPart(prefix));
    const opened = await openPictures({ ...TEST_S3, prefix });
    expect(opened).toMatchObject({ ok: true, line: `Pictures: in the bucket "${TEST_BUCKET}", under ${prefix} at ${new URL(TEST_S3_URL).host}.` });
    expect((opened as { storage: unknown }).storage).toBeInstanceOf(S3Storage);
    const client = s3Client(TEST_S3);
    expect((await client.send(new ListObjectsV2Command({ Bucket: TEST_BUCKET, Prefix: prefix }))).KeyCount).toBe(0);
    client.destroy();
  });

  it("refuses a bucket that does not exist", async () => {
    const opened = await openPictures({ ...TEST_S3, bucket: `missing-${crypto.randomBytes(4).toString("hex")}` });
    expect(opened).toMatchObject({ ok: false, words: expect.stringContaining("there is no bucket of that name there. Make it first") });
  });

  it("refuses keys the storage does not know, without saying them", async () => {
    const opened = await openPictures({ ...TEST_S3, keys: { accessKeyId: "nobody", secretAccessKey: "wrong-secret-123" } });
    expect(opened).toMatchObject({ ok: false, words: expect.stringContaining("it refused Pinpoint's keys (InvalidAccessKeyId)") });
    expect((opened as { words: string }).words).not.toMatch(/nobody|wrong-secret-123/);
  });

  it("refuses a storage that cannot be reached", async () => {
    const opened = await openPictures({ ...TEST_S3, endpoint: "http://127.0.0.1:1" });
    const bucket = TEST_BUCKET.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const words = new RegExp(`^Pinpoint cannot keep pictures in the bucket "${bucket}" at 127\\.0\\.0\\.1:1: it cannot be reached \\(.+\\)\\. Check AWS_ENDPOINT_URL_S3, and that the storage is running\\.$`);
    expect(opened).toMatchObject({ ok: false, words: expect.stringMatching(words) });
  });
});
