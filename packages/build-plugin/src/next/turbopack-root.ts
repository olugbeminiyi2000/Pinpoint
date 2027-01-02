import { createRequire } from "node:module";
import path from "node:path";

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

export function appPrefix(rootDir: string, appRoot: string): string {
  const rel = path.relative(rootDir, appRoot).split(path.sep).join("/");
  if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error(`Pinpoint: the app (${appRoot}) is outside Next's root folder (${rootDir}).`);
  return rel === "" ? "" : `${rel}/`;
}
