import { fileCode } from "./element-id";

// Gives every file a code no other file in the build has, before any id is written (design.md
// 4.3, D-016). Two paths can rarely give the same 8 characters, and a group of any size could
// share one:
//   1. work out the code of every path;
//   2. in each group sharing a code, sorted by path, the first keeps it; each other path takes
//      the code of "<path>#<n>" with the smallest n (1, 2, 3 ...) that no path uses yet.
// The answer depends only on the list of paths, so every worker and every run agrees, and a
// file's code changes only if a new path clashes with it.

export type FileCodeTable = Record<string, string>; // path -> code

export function makeFileCodeTable(paths: readonly string[], codeOf: (text: string) => string = fileCode): FileCodeTable {
  const sorted = [...new Set(paths)].sort();
  const first = new Map<string, string>(); // code -> the path that keeps it
  const losers: string[] = [];
  for (const p of sorted) {
    const code = codeOf(p);
    if (first.has(code)) losers.push(p);
    else first.set(code, p);
  }
  const used = new Set(first.keys());
  const table: FileCodeTable = {};
  for (const [code, p] of first) table[p] = code;
  for (const p of losers) {
    let n = 1;
    let code = codeOf(`${p}#${n}`);
    while (used.has(code)) code = codeOf(`${p}#${++n}`);
    used.add(code);
    table[p] = code;
  }
  return Object.fromEntries(Object.entries(table).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}
