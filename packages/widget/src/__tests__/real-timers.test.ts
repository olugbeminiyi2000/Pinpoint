import path from "node:path";
import vm from "node:vm";
import { build } from "esbuild";
import { describe, expect, it } from "vitest";
import { widgetBuildOptions } from "../../bundle-options.mjs";

// D-186: the freezer wraps the page's timers, so the widget's bundle must take its own from
// real-timers.ts, as they were when it started. Preact's effects call them bare too.
describe("the widget's own timers", () => {
  it("are the ones from before the freezer wrapped the page's", async () => {
    const result = await build({
      ...widgetBuildOptions,
      stdin: {
        contents: `window.wrapPage(); setTimeout(() => {}, 0); setInterval(() => {}, 0); requestAnimationFrame(() => {}); clearTimeout(1); clearInterval(1); cancelAnimationFrame(1);`,
        resolveDir: path.join(__dirname, ".."),
        loader: "ts",
      },
      write: false,
    });
    const calls: string[] = [];
    const page: Record<string, unknown> = {};
    const names = ["setTimeout", "setInterval", "requestAnimationFrame", "clearTimeout", "clearInterval", "cancelAnimationFrame"];
    for (const name of names) page[name] = () => calls.push(`real ${name}`);
    page.window = page;
    page.wrapPage = () => {
      for (const name of names) page[name] = () => calls.push(`wrapped ${name}`);
    };
    vm.runInNewContext(new TextDecoder().decode(result.outputFiles[0]!.contents), page);
    expect(calls).toEqual(names.map((name) => `real ${name}`));
  });
});
