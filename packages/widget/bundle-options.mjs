// What the widget's bundle is built with, shared by bundle.mjs and the tests that build it.
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export const widgetBuildOptions = {
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2020",
  minify: true,
  legalComments: "none",
  jsx: "automatic",
  jsxImportSource: "preact",
  // The widget's own timers, never the ones the freezer wraps (src/real-timers.ts, D-186).
  inject: [path.join(here, "src", "real-timers.ts")],
};
