import { describe, expect, it } from "vitest";
import { ALPHABET, fromBase32, hashBase32, toBase32 } from "../base32";
import { parseOpaqueId } from "@pinpointjs/shared";
import { elementId, fileCode, FILE_CODE_LENGTH, splitId } from "../element-id";
import { clashPrint } from "../clash-print";
import { makeFileCodeTable } from "../file-code-table";

describe("base32", () => {
  it("writes whole numbers without padding and reads them back", () => {
    expect(toBase32(0)).toBe("0");
    expect(toBase32(31)).toBe("z");
    expect(toBase32(32)).toBe("10");
    for (const n of [0, 1, 31, 32, 1023, 1024, 32767, 1_000_000]) expect(fromBase32(toBase32(n))).toBe(n);
  });

  it("refuses what is not one of its characters", () => {
    expect(fromBase32("")).toBeNull();
    expect(fromBase32("1i")).toBeNull();
    expect(() => toBase32(-1)).toThrow();
    expect(() => toBase32(1.5)).toThrow();
  });

  it("uses no look-alike letters", () => {
    expect(ALPHABET).toHaveLength(32);
    for (const ch of "ilou") expect(ALPHABET).not.toContain(ch);
  });

  it("takes a hash's first bits, the same every time", () => {
    expect(hashBase32("src/a.tsx", 8)).toBe(hashBase32("src/a.tsx", 8));
    expect(hashBase32("src/a.tsx", 8)).not.toBe(hashBase32("src/b.tsx", 8));
    expect(hashBase32("src/a.tsx", 12).startsWith(hashBase32("src/a.tsx", 8))).toBe(true);
    // SHA-256("abc") starts ba7816bf: 10111 01001 11100 00001 0110 -> "q", "9", "w", "1"
    expect(hashBase32("abc", 4)).toBe("q9w1");
  });
});

describe("element ids", () => {
  it("are the file code followed by the position", () => {
    const code = fileCode("src/a.tsx");
    expect(code).toHaveLength(FILE_CODE_LENGTH);
    expect(elementId(code, 0)).toBe(`${code}0`);
    expect(elementId(code, 40)).toBe(`${code}18`);
    expect(splitId(`${code}18`)).toEqual({ code, position: 40 });
  });

  it("split only what can be an id", () => {
    expect(splitId("abcdefgh")).toBeNull();
    expect(splitId("abcdefghi!")).toBeNull();
    expect(splitId("src/a.tsx:4:2")).toBeNull();
  });

  it("are read back by the server the way the plugin writes them (shared parseOpaqueId)", () => {
    const code = fileCode("src/a.tsx");
    for (const position of [0, 1, 31, 32, 33, 1023, 1024, 99_999]) {
      expect(parseOpaqueId(elementId(code, position))).toEqual({ code, position });
    }
  });
});

describe("the file-code table", () => {
  // A stand-in hash that makes clashes on purpose: every path starting "x" shares one code.
  const clashing = (text: string) => (text.startsWith("x") && !text.includes("#") ? "SAME" : `c:${text}`);

  it("gives each path its own code", () => {
    const table = makeFileCodeTable(["src/a.tsx", "src/b.tsx"]);
    expect(table["src/a.tsx"]).toBe(fileCode("src/a.tsx"));
    expect(new Set(Object.values(table)).size).toBe(2);
  });

  it("settles a clash: the first path by name keeps the code, the others take <path>#n", () => {
    const table = makeFileCodeTable(["x/b", "x/a", "x/c"], clashing);
    expect(table).toEqual({ "x/a": "SAME", "x/b": "c:x/b#1", "x/c": "c:x/c#1" });
  });

  it("skips a #n whose code is already taken, by any path", () => {
    const hash = (text: string) => ({ "p/a": "K", "p/b": "K", "p/b#1": "L", "q": "L", "p/b#2": "M" })[text] ?? `c:${text}`;
    expect(makeFileCodeTable(["p/a", "p/b", "q"], hash)).toEqual({ "p/a": "K", "p/b": "M", q: "L" });
  });

  it("settles a group of any size, with every code different", () => {
    const paths = Array.from({ length: 50 }, (_, i) => `x/${i}`);
    const table = makeFileCodeTable(paths, clashing);
    expect(new Set(Object.values(table)).size).toBe(50);
  });

  it("depends only on the list of paths, not their order or repeats", () => {
    const a = makeFileCodeTable(["x/b", "x/a", "src/c"], clashing);
    const b = makeFileCodeTable(["src/c", "x/a", "x/b", "x/a"], clashing);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("keeps a file's code when an unrelated file is added", () => {
    const before = makeFileCodeTable(["src/a.tsx", "src/b.tsx"]);
    const after = makeFileCodeTable(["src/a.tsx", "src/b.tsx", "src/new.tsx"]);
    expect(after["src/a.tsx"]).toBe(before["src/a.tsx"]);
    expect(after["src/b.tsx"]).toBe(before["src/b.tsx"]);
  });
});

describe("the clash fingerprint", () => {
  it("stays the same while no file is moved by a clash, whatever files come and go", () => {
    expect(clashPrint(makeFileCodeTable(["src/a.tsx"]))).toBe(clashPrint(makeFileCodeTable(["src/a.tsx", "src/b.tsx"])));
  });

  it("changes when a file is moved by a clash", () => {
    const plain = makeFileCodeTable(["src/a.tsx", "src/b.tsx"]);
    const moved = { ...plain, "src/b.tsx": fileCode("src/b.tsx#1") };
    expect(clashPrint(moved)).not.toBe(clashPrint(plain));
  });
});
