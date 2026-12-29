import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { DiskStorage } from "../pictures/disk-storage";
import { isWebp } from "../pictures/picture-storage";
import { TICKET_LIFETIME_MS, makeTicket, readTicket } from "../pictures/signed-ticket";

const secret = crypto.randomBytes(32);

describe("signed tickets", () => {
  it("reads back what was put in", () => {
    const { ticket } = makeTicket(secret, { picture: "abc" }, 1000);
    expect(readTicket(secret, ticket, 2000)).toEqual({ ok: true, data: { picture: "abc", exp: 1000 + TICKET_LIFETIME_MS } });
  });

  it("stops working when it expires", () => {
    const { ticket } = makeTicket(secret, { picture: "abc" }, 1000);
    expect(readTicket(secret, ticket, 1000 + TICKET_LIFETIME_MS)).toEqual({ ok: false, reason: "expired" });
  });

  it("refuses a ticket made with another secret, or with its data changed", () => {
    const { ticket } = makeTicket(secret, { picture: "abc" });
    expect(readTicket(crypto.randomBytes(32), ticket)).toEqual({ ok: false, reason: "bad" });
    const [, signature] = ticket.split(".");
    const changed = Buffer.from(JSON.stringify({ picture: "xyz", exp: Date.now() + 1000 })).toString("base64url");
    expect(readTicket(secret, `${changed}.${signature}`)).toEqual({ ok: false, reason: "bad" });
    expect(readTicket(secret, "nonsense")).toEqual({ ok: false, reason: "bad" });
  });
});

describe("pictures on disk", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pinpoint-disk-"));
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  const storage = new DiskStorage(dir);
  const key = `sample/1/${crypto.randomUUID()}.webp`;

  it("saves and reads a picture, and keeps the first copy of a key", async () => {
    await storage.save(key, new Uint8Array([1, 2, 3]));
    await storage.save(key, new Uint8Array([9, 9, 9]));
    expect(await storage.read(key)).toEqual(new Uint8Array([1, 2, 3]));
    expect(fs.readdirSync(path.join(dir, "sample", "1"))).toHaveLength(1); // no temp file left behind
  });

  it("never reads or writes outside its folder", async () => {
    await expect(storage.save("../escape.webp", new Uint8Array([1]))).rejects.toThrow("not a picture key");
    await expect(storage.read("sample/1/../../x.webp")).rejects.toThrow("not a picture key");
  });

  it("knows a WebP file by its first bytes", () => {
    expect(isWebp(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe(true);
    expect(isWebp(new TextEncoder().encode("\x89PNG\r\n\x1a\n0000"))).toBe(false);
  });
});
