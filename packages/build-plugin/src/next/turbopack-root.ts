import { createRequire } from "node:module";
import path from "node:path";

// The folder Turbopack measures paths from. Its rule conditions match paths from this folder,
// so the source-folder condition must start with the app's place in it. Next decides it in this
// order (next/dist/server/config.js): outputFileTracingRoot, turbopack.root, then its own search
// for the topmost lockfile or workspace above the app (next/dist/lib/find-root.js). That search
// is asked of Next itself rather than copied, so it cannot drift from Next's own answer.

type RootConfig = { outputFileTracingRoot?: string; turbopack?: { root?: string } };

type FindRoot = { findRootDirAndLockFiles(cwd: string): { rootDir: string } };

export function turbopackRoot(config: RootConfig, appRoot: string): string {
  const set = config.outputFileTracingRoot ?? config.turbopack?.root ?? process.env.NEXT_PRIVATE_OUTPUT_TRACE_ROOT;
  if (set) return path.resolve(appRoot, set);
  let findRoot: FindRoot;
  try {
    findRoot = createRequire(path.join(appRoot, "package.json"))("next/dist/lib/find-root.js") as FindRoot;
  } catch {
    throw new Error("Pinpoint: could not ask Next where its root folder is. Set turbopack.root in next.config.");
  }
  return findRoot.findRootDirAndLockFiles(appRoot).rootDir;
}

// The app's folder seen from the Turbopack root, with forward slashes and a closing "/", or "".
export function appPrefix(rootDir: string, appRoot: string): string {
  const rel = path.relative(rootDir, appRoot).split(path.sep).join("/");
  if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error(`Pinpoint: the app (${appRoot}) is outside Next's root folder (${rootDir}).`);
  return rel === "" ? "" : `${rel}/`;
}
