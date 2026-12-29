// Stamping spike: merges the manifest pieces of a build with the real readPieces (D-015) and
// checks the ids are unique. Stops on any broken piece or copies that differ.
// Usage (from the repo root): node --import tsx spikes/stamping/summarise-manifest.ts <pieces folder> <out file>
import fs from "node:fs";
import { readPieces } from "../../packages/build-plugin/src/manifest/read-pieces";

type Element = { id: string; file: string; line: number; col: number; tag: string; kind: string; component: string | null };

const [dir, out] = process.argv.slice(2);
if (!dir || !out) throw new Error("usage: summarise-manifest.ts <pieces folder> <out file>");

const finished = fs.readdirSync(dir).filter((name) => name.endsWith(".json") && !name.startsWith("."));
const leftovers = fs.readdirSync(dir).filter((name) => name.endsWith(".tmp"));
const pieces = readPieces(dir);
const elements: Record<string, Omit<Element, "id">> = {};
let total = 0, drawn = 0, usage = 0, clashes = 0;
for (const piece of pieces.values()) {
  for (const e of piece.elements as Element[]) {
    total++;
    if (e.kind === "drawn") drawn++;
    else usage++;
    if (elements[e.id]) clashes++;
    elements[e.id] = { file: e.file, line: e.line, col: e.col, tag: e.tag, kind: e.kind, component: e.component };
  }
}
fs.writeFileSync(out, JSON.stringify({ project: "real-app-spike", created_at: new Date().toISOString(), elements }));
console.log(JSON.stringify({
  pieceFiles: finished.length,
  sourceFiles: pieces.size,
  tempFilesLeft: leftovers.length,
  total, unique: Object.keys(elements).length, drawn, usage, clashes,
  manifestKB: (fs.statSync(out).size / 1024).toFixed(1),
}));
