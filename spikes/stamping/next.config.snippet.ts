import path from "node:path";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { sourceCondition } = require("./pinpoint-spike/dist/next/source-condition.js");

const ppMode = process.env.PINPOINT_BUILD;
const ppFolders = process.env.PINPOINT_SOURCE_FOLDERS?.split(",");
const ppRules = ppMode ? {
  "*.tsx": {
    condition: sourceCondition(ppFolders, process.cwd()),
    loaders: [{ loader: "./pinpoint-spike/pp-loader.cjs", options: { root: process.cwd(), mode: ppMode === "dev" ? "dev" : "build", manifestDir: path.join(process.cwd(), ".pinpoint-manifest"), position: process.env.PINPOINT_ATTR_POSITION ?? "last", serverUses: process.env.PINPOINT_SERVER_USES !== "off" } }],
  },
} : undefined;

export { ppRules };
