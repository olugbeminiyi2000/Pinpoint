import fs from "node:fs/promises";
import path from "node:path";

const TYPES: Record<string, string> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const BESIDE = new Set(["theme.js", "icon.svg"]);

export type InboxFile = { bytes: Buffer; type: string; immutable: boolean };

export async function inboxFile(dir: string | undefined, name: string): Promise<InboxFile | null> {
  if (!dir) return null;
  const extension = path.extname(name);
  if (name.startsWith("assets/")) {
    if (!/^assets\/[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(name) || !TYPES[extension]) return null;
    const bytes = await read(path.join(dir, "assets", name.slice("assets/".length)));
    return bytes ? { bytes, type: TYPES[extension]!, immutable: true } : null;
  }
  if (BESIDE.has(name)) {
    const bytes = await read(path.join(dir, name));
    return bytes ? { bytes, type: TYPES[extension]!, immutable: false } : null;
  }
  const bytes = await read(path.join(dir, "index.html"));
  return bytes ? { bytes, type: "text/html; charset=utf-8", immutable: false } : null;
}

async function read(file: string): Promise<Buffer | null> {
  try {
    return await fs.readFile(file);
  } catch {
    return null;
  }
}
