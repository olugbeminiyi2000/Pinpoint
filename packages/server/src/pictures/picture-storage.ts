// Where picture files live (design.md 9.4). Its own boundary, like the store: a folder on this
// machine (disk-storage.ts), or a private bucket in any storage that speaks S3's language
// (s3-storage.ts, M3 step 14), chosen with a setting (open-pictures.ts).
export interface PictureStorage {
  // Saves the bytes under the key. Saving a key that is already there keeps what is there.
  save(key: string, bytes: Uint8Array): Promise<void>;
  read(key: string): Promise<Uint8Array | null>;
  // Deletes the bytes under the key; a key that is not there is no error.
  remove(key: string): Promise<void>;
}

// Keys are made by the server ("sample/12/<uuid>.webp"), never by a browser; each storage checks
// them all the same, so no key can reach outside its folder or its part of a bucket.
export const SAFE_KEY = /^[a-z0-9-]+\/[0-9]+\/[0-9a-f-]{36}\.webp$/;

export function checkKey(key: string): string {
  if (!SAFE_KEY.test(key)) throw new Error(`Pinpoint: "${key}" is not a picture key.`);
  return key;
}

// Is it a WebP image? A WebP file starts with "RIFF", four bytes of size, then "WEBP".
export function isWebp(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const text = (from: number) => String.fromCharCode(...bytes.subarray(from, from + 4));
  return text(0) === "RIFF" && text(8) === "WEBP";
}
