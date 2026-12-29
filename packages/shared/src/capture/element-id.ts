// An element id as the page carries it (design.md 4.3, 15). Two forms:
// - in a stamped build, opaque: the file's 8-character code plus the position ("k3x9m2pq7");
// - in local development mode, readable: "src/app/layout.tsx:18:4" (file, line, column).
import { z } from "zod";

const OPAQUE = /^[0-9a-hjkmnp-tv-z]{9,16}$/;
const READABLE = /^([^\s:][^:]*):(\d+):(\d+)$/;

export const elementIdSchema = z
  .string()
  .max(500)
  .refine((id) => OPAQUE.test(id) || READABLE.test(id), "an element id is a stamped id or file:line:column");
export type ElementId = z.infer<typeof elementIdSchema>;

export type ReadableId = { file: string; line: number; col: number };

// Base32 without i, l, o and u, as the build plugin writes ids (design.md 4.3).
const BASE32 = "0123456789abcdefghjkmnpqrstvwxyz";

export type OpaqueId = { code: string; position: number };

// "h2k8w1q04" is the file code "h2k8w1q0" and the element at position 4 in that file's piece;
// null for a readable id or anything else (design.md 4.6, "Looking up an id").
export function parseOpaqueId(id: string): OpaqueId | null {
  if (!OPAQUE.test(id)) return null;
  let position = 0;
  for (const ch of id.slice(8)) position = position * 32 + BASE32.indexOf(ch);
  return { code: id.slice(0, 8), position };
}

// The file, line and column of a readable id, or null for an opaque one.
export function parseReadableId(id: string): ReadableId | null {
  const m = READABLE.exec(id);
  if (!m) return null;
  return { file: m[1]!, line: Number(m[2]), col: Number(m[3]) };
}
