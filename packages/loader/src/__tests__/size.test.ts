import path from "node:path";
import zlib from "node:zlib";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";

describe("the loader's size", () => {
  it("is under 3 KB compressed, bundled as host apps get it", async () => {
    const result = await build({
      entryPoints: [path.join(__dirname, "..", "index.ts")],
      bundle: true,
      format: "esm",
      platform: "browser",
      target: "es2020",
      minify: true,
      legalComments: "none",
      write: false,
    });
    const code = result.outputFiles[0]!.contents;
    const compressed = zlib.gzipSync(code, { level: 9 }).length;
    expect(compressed).toBeLessThan(3 * 1024);
    expect(new TextDecoder().decode(code)).not.toMatch(/ZodError|zod/);
  });
});
