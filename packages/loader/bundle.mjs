// Bundles the loader for host apps: one small ES module, minified, with no dependency left to
// resolve. Its compressed size is checked by the tests (design.md 5.1: under 3 KB).
// PINPOINT_OUT_DIR puts it elsewhere (tools/pack-for-host.mjs), leaving dist/ as it is.
import process from "node:process";
import { build } from "esbuild";

const out = process.env.PINPOINT_OUT_DIR ?? "dist";

await build({
  entryPoints: ["src/index.ts"],
  outfile: `${out}/loader.js`,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2020",
  minify: true,
  sourcemap: true,
  legalComments: "none",
});
