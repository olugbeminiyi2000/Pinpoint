import process from "node:process";
import { build } from "esbuild";

const out = process.env.PINPOINT_OUT_DIR ?? "dist";

const common = {
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  external: ["@babel/core", "@babel/types"],
  logLevel: "warning",
};

await Promise.all([
  build({ ...common, entryPoints: ["src/loader/loader.ts"], outfile: `${out}/loader.cjs`, footer: { js: "module.exports = module.exports.default;" } }),
  build({ ...common, entryPoints: ["src/next/with-pinpoint.ts"], outfile: `${out}/next.cjs` }),
  build({ ...common, entryPoints: ["src/build/main.ts"], outfile: `${out}/build.cjs` }),
]);
