// Pictures in a bucket, in any storage that speaks S3's language (design.md 9.4, M3 step 14, D-137):
// Amazon S3 itself, or another that took up its language (Cloudflare R2, Backblaze B2, MinIO and
// others), reached through Amazon's own library. The bucket stays private: pictures pass through
// the server, which hands browsers its own short-lived addresses, as with the folder (D-137).
//
// Each picture is one object, under the bucket's part Pinpoint was given (its prefix) and the
// picture's key: "<prefix>sample/12/<uuid>.webp".
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, type S3Client } from "@aws-sdk/client-s3";
import { checkKey, type PictureStorage } from "./picture-storage";

// Whether S3's answer means "there is nothing under that key".
export function notThere(error: unknown): boolean {
  const e = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e.name === "NoSuchKey" || e.name === "NotFound" || e.$metadata?.httpStatusCode === 404;
}

export class S3Storage implements PictureStorage {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
    private readonly prefix = "",
  ) {}

  private objectOf(key: string): string {
    return `${this.prefix}${checkKey(key)}`;
  }

  // A key already there keeps what is there. Keys are made new for each picture (a random id), so
  // two saves of one key at the same moment do not happen; asking first works on every storage that
  // speaks S3, where a write only if nothing is there is not taken by all.
  async save(key: string, bytes: Uint8Array): Promise<void> {
    const Key = this.objectOf(key);
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key }));
      return;
    } catch (error) {
      if (!notThere(error)) throw error;
    }
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key, Body: bytes, ContentType: "image/webp" }));
  }

  async read(key: string): Promise<Uint8Array | null> {
    try {
      const answer = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: this.objectOf(key) }));
      return answer.Body ? await answer.Body.transformToByteArray() : new Uint8Array();
    } catch (error) {
      if (notThere(error)) return null;
      throw error;
    }
  }

  // S3 answers a delete of a key that is not there as done.
  async remove(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: this.objectOf(key) }));
  }
}
