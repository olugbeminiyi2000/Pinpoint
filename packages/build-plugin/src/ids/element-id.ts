import { fromBase32, hashBase32, toBase32 } from "./base32";

// An element id has two parts, so no two ids in a build can be the same (design.md 4.3, D-016):
//   the file's code (8 characters, unique in the build by the file-code table)
//   + the element's position among the stamped tags of that file, in base32.

export const FILE_CODE_LENGTH = 8;

// The code a path would have before clashes are settled: 40 bits of SHA-256 of the path.
export function fileCode(path: string): string {
  return hashBase32(path, FILE_CODE_LENGTH);
}

export function elementId(code: string, position: number): string {
  return code + toBase32(position);
}

// "h2k8w1q04" becomes { code: "h2k8w1q0", position: 4 }; anything else is null.
export function splitId(id: string): { code: string; position: number } | null {
  if (id.length <= FILE_CODE_LENGTH) return null;
  const position = fromBase32(id.slice(FILE_CODE_LENGTH));
  return position === null ? null : { code: id.slice(0, FILE_CODE_LENGTH), position };
}
