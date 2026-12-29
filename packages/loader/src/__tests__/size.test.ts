import path from "node:path";
import zlib from "node:zlib";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";

// Design.md 5.1: the loader is under 3 KB compressed, since every page of the host app carries it.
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
    // Only types and the plain limits come from the shared package: no zod in the page (D-047).
    expect(new TextDecoder().decode(code)).not.toMatch(/ZodError|zod/);
  });
});
