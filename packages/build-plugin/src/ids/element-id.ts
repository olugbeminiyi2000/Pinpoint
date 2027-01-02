import { fromBase32, hashBase32, toBase32 } from "./base32";

export const FILE_CODE_LENGTH = 8;

export function fileCode(path: string): string {
  return hashBase32(path, FILE_CODE_LENGTH);
}

export function elementId(code: string, position: number): string {
  return code + toBase32(position);
}

export function splitId(id: string): { code: string; position: number } | null {
  if (id.length <= FILE_CODE_LENGTH) return null;
  const position = fromBase32(id.slice(FILE_CODE_LENGTH));
  return position === null ? null : { code: id.slice(0, FILE_CODE_LENGTH), position };
}
