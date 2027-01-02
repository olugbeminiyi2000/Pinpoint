import crypto from "node:crypto";

export const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";

export function toBase32(n: number): string {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`Pinpoint: ${n} is not a whole number 0 or above.`);
  let out = "";
  do {
    out = ALPHABET[n % 32] + out;
    n = Math.floor(n / 32);
  } while (n > 0);
  return out;
}

export function fromBase32(text: string): number | null {
  if (text === "") return null;
  let n = 0;
  for (const ch of text) {
    const digit = ALPHABET.indexOf(ch);
    if (digit < 0) return null;
    n = n * 32 + digit;
  }
  return n;
}

export function hashBase32(text: string, chars: number): string {
  const bytes = crypto.createHash("sha256").update(text).digest();
  let out = "";
  let buffer = 0;
  let bits = 0;
  let i = 0;
  while (out.length < chars) {
    buffer = (buffer << 8) | bytes[i++]!;
    bits += 8;
    while (bits >= 5 && out.length < chars) {
      out += ALPHABET[(buffer >> (bits - 5)) & 31];
      bits -= 5;
    }
    buffer &= (1 << bits) - 1;
  }
  return out;
}
