// Bundles the widget for the browser: one script the loader adds to the page (dist/widget.js),
// and the two fonts the server hands out next to it (dist/fonts). Run by "npm run build".
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { build } from "esbuild";
import { widgetBuildOptions } from "./bundle-options.mjs";
import { visibleMediaPatch } from "./media-patch.mjs";

const require = createRequire(import.meta.url);

// The picture library's patch: see media-patch.mjs.
const mediaPatch = visibleMediaPatch();

await build({
  entryPoints: ["src/main.ts"],
  outfile: "dist/widget.js",
  ...widgetBuildOptions,
  sourcemap: true,
  plugins: [mediaPatch.plugin],
});
if (!mediaPatch.applied()) throw new Error("the visible-media patch was not applied: the picture library was not found");

fs.mkdirSync("dist/fonts", { recursive: true });
const fonts = [
  ["inter-ui/variable/InterVariable.woff2", "inter.woff2"],
  ["@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2", "mono.woff2"],
];
for (const [from, to] of fonts) fs.copyFileSync(require.resolve(from), path.join("dist/fonts", to));
