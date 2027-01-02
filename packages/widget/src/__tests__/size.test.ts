import path from "node:path";
import zlib from "node:zlib";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import { widgetBuildOptions } from "../../bundle-options.mjs";

describe("the widget's size", () => {
  it("has no zod in it and stays under 58 KB compressed", async () => {
    const result = await build({
      entryPoints: [path.join(__dirname, "..", "main.ts")],
      ...widgetBuildOptions,
      write: false,
    });
    const code = result.outputFiles[0]!.contents;
    expect(new TextDecoder().decode(code)).not.toMatch(/ZodError|\$ZodType/);
    expect(zlib.gzipSync(code, { level: 9 }).length).toBeLessThan(58 * 1024);
  });
});
