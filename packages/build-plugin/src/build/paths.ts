import path from "node:path";

export type BuildPaths = {
  root: string;
  build: string;
  settings: string;
  fileCodes: string;
  manifest: string;
  store: string;
  cache: string;
};

export function buildPaths(root: string): BuildPaths {
  const pinpoint = path.join(root, ".pinpoint");
  const build = path.join(pinpoint, "build");
  return {
    root,
    build,
    settings: path.join(build, "settings.json"),
    fileCodes: path.join(build, "file-codes.json"),
    manifest: path.join(build, "manifest.json"),
    store: path.join(build, "store"),
    cache: path.join(pinpoint, "cache"),
  };
}
