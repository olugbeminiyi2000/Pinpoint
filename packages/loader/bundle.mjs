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
