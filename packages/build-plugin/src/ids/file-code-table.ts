import { fileCode } from "./element-id";

export type FileCodeTable = Record<string, string>;

export function makeFileCodeTable(paths: readonly string[], codeOf: (text: string) => string = fileCode): FileCodeTable {
  const sorted = [...new Set(paths)].sort();
  const first = new Map<string, string>();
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
