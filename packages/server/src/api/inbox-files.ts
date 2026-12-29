// The inbox app's files (D-093), built by Vite into packages/inbox/dist. Files under `assets/` have
// their content's fingerprint in their names, so a browser may keep them for good; any other
// address is one of the app's screens and gets index.html, where the app reads the address itself.
// A few files of the app's own sit beside index.html under fixed names (packages/inbox/public),
// such as theme.js, which sets the chosen theme before the page draws (D-159), and icon.svg, the
// tab icon (D-181); they are not kept
// for good, since their names do not change when they do.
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
    // Only plain names, inside the folder: no "..", no backslashes, no hidden files.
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
