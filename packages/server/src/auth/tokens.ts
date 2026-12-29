// Random tokens for sessions and one-time links. The token goes to the person; only its SHA-256 is
// stored (rule 17.8). A token is 32 random bytes, so unlike a password it cannot be guessed, and a
// fast hash is enough.
import crypto from "node:crypto";

export function newToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function tokenHash(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

// A token's shape, checked before the database is asked: 43 base64url characters.
export function looksLikeToken(text: string | undefined): text is string {
  return text !== undefined && /^[A-Za-z0-9_-]{43}$/.test(text);
}

// Compares two strings in time that does not depend on where they first differ.
export function sameText(a: string, b: string): boolean {
  const x = crypto.createHash("sha256").update(a, "utf8").digest();
  const y = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(x, y);
}
