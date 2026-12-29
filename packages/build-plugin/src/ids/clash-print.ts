import crypto from "node:crypto";
import { fileCode } from "./element-id";
import type { FileCodeTable } from "./file-code-table";

// A fingerprint of the files whose code is not simply the code of their path: the ones moved
// by a clash. Every other file's code depends only on its own path, so only these can change a
// file's ids without a change to the file. Turbopack's cache must know of them (D-042); almost
// always the list is empty and the fingerprint never changes.
export function clashPrint(table: FileCodeTable): string {
  const moved = Object.entries(table).filter(([file, code]) => fileCode(file) !== code);
  return crypto.createHash("sha256").update(JSON.stringify(moved)).digest("hex").slice(0, 16);
}
