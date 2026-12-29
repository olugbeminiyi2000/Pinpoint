import path from "node:path";
import zlib from "node:zlib";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import { widgetBuildOptions } from "../../bundle-options.mjs";

// D-047: the widget takes only types and plain limits from the shared package, never its zod
// schemas, which would make it about seven times larger. D-157: 56 KB since the pins and their
// panel (about 48 KB with them); the widget is fetched only by browsers where Pinpoint was turned
// on, never by the app's other visitors, who get the loader alone. D-186: 58 KB since freezing the
// page and the widget's own timers.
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
