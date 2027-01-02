import crypto from "node:crypto";
import { fileCode } from "./element-id";
import type { FileCodeTable } from "./file-code-table";

export function clashPrint(table: FileCodeTable): string {
  const moved = Object.entries(table).filter(([file, code]) => fileCode(file) !== code);
  return crypto.createHash("sha256").update(JSON.stringify(moved)).digest("hex").slice(0, 16);
}
