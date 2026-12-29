import fs from "node:fs";
import path from "node:path";

// The Turbopack rule condition that keeps the loader to the host app's own source
// folders (design.md 4.7, D-013). A folder glob in the rule's name matched no file
// in the stamping spike, so the folders become a RegExp path condition instead.

export const DEFAULT_SOURCE_FOLDERS: readonly string[] = ["src"];

export type SourceCondition = {
  all: [{ not: "foreign" }, { path: RegExp }];
};

// Thrown when the setting is wrong. The build stops with this message, because a
// wrong folder would otherwise stamp nothing and say nothing.
export class SourceFolderError extends Error {
  override name = "SourceFolderError";
}

// "./src/", "src\\app" and "src/app" all become "src/app".
export function normaliseFolder(folder: string): string {
  return folder
    .trim()
    .replace(/\\/g, "/")
    .replace(/^(\.\/)+/, "")
    .replace(/\/+$/, "")
    .replace(/\/{2,}/g, "/");
}

function escapeForRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

// Checks every folder, then builds the condition. `root` is the host app's folder;
// each source folder must exist inside it. Turbopack matches the condition against paths from
// its own root folder, which in a monorepo is above the app (next/turbopack-root.ts), so
// `prefix` is the app's folder seen from there: "" for a lone app, "apps/sample/" in ours.
export function sourceCondition(
  folders: readonly string[] = DEFAULT_SOURCE_FOLDERS,
  root: string = process.cwd(),
  prefix = "",
): SourceCondition {
  if (folders.length === 0) {
    throw new SourceFolderError("Pinpoint: sourceFolders is empty. Give at least one folder, such as \"src\".");
  }
  const cleaned = folders.map((folder) => {
    const name = normaliseFolder(folder);
    if (name === "" || name === ".") {
      throw new SourceFolderError(
        `Pinpoint: "${folder}" is the whole app. Name the folders that hold its code, such as "src".`,
      );
    }
    if (path.isAbsolute(folder) || /^[a-zA-Z]:/.test(name) || name.startsWith("/")) {
      throw new SourceFolderError(`Pinpoint: "${folder}" must be relative to the app's folder, such as "src".`);
    }
    if (name.split("/").includes("..")) {
      throw new SourceFolderError(`Pinpoint: "${folder}" climbs out of the app's folder with "..".`);
    }
    if (name.split("/").includes("node_modules")) {
      throw new SourceFolderError(`Pinpoint: "${folder}" is inside node_modules. Only the app's own code is stamped.`);
    }
    const full = path.join(root, name);
    if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) {
      throw new SourceFolderError(`Pinpoint: the source folder "${folder}" does not exist in ${root}.`);
    }
    return name;
  });
  const unique = [...new Set(cleaned)];
  const pattern = new RegExp(`^${escapeForRegExp(prefix)}(?:${unique.map(escapeForRegExp).join("|")})\\/`);
  return { all: [{ not: "foreign" }, { path: pattern }] };
}
