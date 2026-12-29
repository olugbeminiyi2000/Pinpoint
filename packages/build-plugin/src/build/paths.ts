import path from "node:path";

// Where Pinpoint keeps its build files, inside the app's own folder (kept out of git by
// .pinpoint/ in .gitignore, design.md 14.6):
//   .pinpoint/build/settings.json    the withPinpoint settings, for the join after the build
//   .pinpoint/build/file-codes.json  the file-code table (design.md 4.3)
//   .pinpoint/build/manifest.json    the build's manifest, made by the join
//   .pinpoint/build/store/           the pieces, once each, named by fingerprint
//   .pinpoint/cache/                 the stamping cache (4.6)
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
