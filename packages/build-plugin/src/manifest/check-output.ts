import fs from "node:fs";
import path from "node:path";
import type { Piece } from "@pinpointjs/shared";
import { splitId } from "../ids/element-id";

// Reads the ids written into the built app and finds any the manifest cannot lead back to a tag
// (D-042). They appear as attributes in pages (data-pp="h2k8w1q04") and as props in code
// ("data-pp":"h2k8w1q04", escaped inside the payloads Next writes as text). Next's own cache
// folder is passed over: it is not the app.

const ID_ATTR = /data-pp(?:-at|-sc)?\\*"?\s*[:=]\s*\\*"([0-9a-z ]+)\\*"/g;
const READ = new Set([".js", ".html", ".rsc", ".body", ".json", ".txt"]);

export type OutputCheck = {
  found: number; // different ids seen
  unknown: { id: string; file: string }[];
};

function* outputFiles(dir: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "cache") yield* outputFiles(full);
    } else if (READ.has(path.extname(entry.name))) {
      yield full;
    }
  }
}

export function knows(pieces: ReadonlyMap<string, Piece>, id: string): boolean {
  const parts = splitId(id);
  if (!parts) return false;
  const piece = pieces.get(parts.code);
  return !!piece && parts.position < piece.elements.length;
}

export function checkOutput(distDir: string, pieces: ReadonlyMap<string, Piece>): OutputCheck {
  const seen = new Set<string>();
  const unknown: OutputCheck["unknown"] = [];
  if (!fs.existsSync(distDir)) return { found: 0, unknown };
  for (const file of outputFiles(distDir)) {
    const text = fs.readFileSync(file, "utf8");
    for (const match of text.matchAll(ID_ATTR)) {
      for (const id of match[1]!.split(" ")) {
        if (id === "" || seen.has(id)) continue;
        seen.add(id);
        if (!knows(pieces, id)) unknown.push({ id, file: path.relative(distDir, file) });
      }
    }
  }
  return { found: seen.size, unknown };
}
