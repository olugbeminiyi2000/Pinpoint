import crypto from "node:crypto";

export const TICKET_LIFETIME_MS = 10 * 60 * 1000;

const encode = (data: Buffer | string) => Buffer.from(data).toString("base64url");

function sign(secret: Buffer, body: string): string {
  return encode(crypto.createHmac("sha256", secret).update(body).digest());
}

export function makeTicket<T extends object>(secret: Buffer, data: T, now = Date.now()): { ticket: string; expiresAt: Date } {
  const expiresAt = new Date(now + TICKET_LIFETIME_MS);
  const body = encode(JSON.stringify({ ...data, exp: expiresAt.getTime() }));
  return { ticket: `${body}.${sign(secret, body)}`, expiresAt };
}

export function readTicket<T>(secret: Buffer, ticket: string, now = Date.now()): { ok: true; data: T } | { ok: false; reason: "bad" | "expired" } {
  const dot = ticket.indexOf(".");
  if (dot <= 0) return { ok: false, reason: "bad" };
  const body = ticket.slice(0, dot);
  const given = Buffer.from(ticket.slice(dot + 1), "base64url");
  const expected = Buffer.from(sign(secret, body), "base64url");
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return { ok: false, reason: "bad" };
  let parsed: T & { exp: number };
  try {
    parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "bad" };
  }
  if (typeof parsed.exp !== "number" || parsed.exp <= now) return { ok: false, reason: "expired" };
  return { ok: true, data: parsed };
}
