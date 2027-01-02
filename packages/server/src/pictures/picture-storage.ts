export interface PictureStorage {
  save(key: string, bytes: Uint8Array): Promise<void>;
  read(key: string): Promise<Uint8Array | null>;
  remove(key: string): Promise<void>;
}

export const SAFE_KEY = /^[a-z0-9-]+\/[0-9]+\/[0-9a-f-]{36}\.webp$/;

export function checkKey(key: string): string {
  if (!SAFE_KEY.test(key)) throw new Error(`Pinpoint: "${key}" is not a picture key.`);
  return key;
}

export function isWebp(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const text = (from: number) => String.fromCharCode(...bytes.subarray(from, from + 4));
  return text(0) === "RIFF" && text(8) === "WEBP";
}
