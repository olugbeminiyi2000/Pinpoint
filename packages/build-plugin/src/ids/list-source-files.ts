import fs from "node:fs";
import path from "node:path";

export const STAMPED_EXTENSIONS = [".tsx", ".jsx"];

const TEST_FILE = /\.(test|spec)\.[jt]sx?$/;

export function listSourceFiles(root: string, folders: readonly string[]): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === "__tests__") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && STAMPED_EXTENSIONS.includes(path.extname(entry.name)) && !TEST_FILE.test(entry.name)) {
        out.push(path.relative(root, full).split(path.sep).join("/"));
      }
    }
  };
  for (const folder of folders) walk(path.join(root, folder));
  return [...new Set(out)].sort();
}
