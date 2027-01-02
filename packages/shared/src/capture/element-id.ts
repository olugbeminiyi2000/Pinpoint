import { z } from "zod";

const OPAQUE = /^[0-9a-hjkmnp-tv-z]{9,16}$/;
const READABLE = /^([^\s:][^:]*):(\d+):(\d+)$/;

export const elementIdSchema = z
  .string()
  .max(500)
  .refine((id) => OPAQUE.test(id) || READABLE.test(id), "an element id is a stamped id or file:line:column");
export type ElementId = z.infer<typeof elementIdSchema>;

export type ReadableId = { file: string; line: number; col: number };

const BASE32 = "0123456789abcdefghjkmnpqrstvwxyz";

export type OpaqueId = { code: string; position: number };

export function parseOpaqueId(id: string): OpaqueId | null {
  if (!OPAQUE.test(id)) return null;
  let position = 0;
  for (const ch of id.slice(8)) position = position * 32 + BASE32.indexOf(ch);
  return { code: id.slice(0, 8), position };
}

export function parseReadableId(id: string): ReadableId | null {
  const m = READABLE.exec(id);
  if (!m) return null;
  return { file: m[1]!, line: Number(m[2]), col: Number(m[3]) };
}
