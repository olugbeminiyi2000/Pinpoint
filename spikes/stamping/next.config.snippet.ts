// Stamping spike: the lines added to the scratch copy's next.config.ts (never to the real app itself).
// The loader files were copied into <scratch copy>/pinpoint-spike/, because Turbopack does not
// resolve files outside the project's own folder, and the real build-plugin modules were
// compiled into <scratch copy>/pinpoint-spike/dist (spikes/README.md).
import path from "node:path";

// The real setting from packages/build-plugin (D-013). require gives `any`, so the real app's own
// type check does not need declarations for the compiled file.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { sourceCondition } = require("./pinpoint-spike/dist/next/source-condition.js");

const ppMode = process.env.PINPOINT_BUILD;
// Which folders to stamp. Left out, the default is ["src"].
const ppFolders = process.env.PINPOINT_SOURCE_FOLDERS?.split(",");
const ppRules = ppMode ? {
  "*.tsx": {
    // Built from the folder setting and checked: a folder that does not exist stops the build.
    // A folder glob in the rule name ("src/**/*.tsx") matched no file.
    condition: sourceCondition(ppFolders, process.cwd()),
    loaders: [{ loader: "./pinpoint-spike/pp-loader.cjs", options: { root: process.cwd(), mode: ppMode === "dev" ? "dev" : "build", manifestDir: path.join(process.cwd(), ".pinpoint-manifest"), position: process.env.PINPOINT_ATTR_POSITION ?? "last", serverUses: process.env.PINPOINT_SERVER_USES !== "off" } }],
    // No `as`: `as: "*.tsx"` renamed every file to x.tsx.tsx and broke imports.
  },
} : undefined;

// ...and inside the returned config object:
//   ...(ppRules ? { turbopack: { rules: ppRules } } : {}),
export { ppRules };
