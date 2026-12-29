// Bundles the parts Next and Node run directly into plain CommonJS files in dist/ (D-041): the
// Turbopack loader, withPinpoint for next.config, and the pinpoint-build command. Babel stays
// outside the bundle, as a dependency. PINPOINT_OUT_DIR puts them elsewhere
// (tools/pack-for-host.mjs), leaving dist/ as it is.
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
  // Turbopack calls the loader as module.exports, so the default export is put there.
  build({ ...common, entryPoints: ["src/loader/loader.ts"], outfile: `${out}/loader.cjs`, footer: { js: "module.exports = module.exports.default;" } }),
  build({ ...common, entryPoints: ["src/next/with-pinpoint.ts"], outfile: `${out}/next.cjs` }),
  build({ ...common, entryPoints: ["src/build/main.ts"], outfile: `${out}/build.cjs` }),
]);
