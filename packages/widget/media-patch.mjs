// A patch to the picture library, applied when it is bundled (D-030), shared by the widget's
// bundle and the picture checks (tools/picture-checks, D-063), so both run exactly the same code.
//
// Before copying, the library waits for every image and video under the copied element to load,
// up to its one time limit (30 s). An image that is hidden, or lazy and outside the screen, never
// loads (the browser does not fetch it), so every picture waited the full 30 s on the real app. Such an
// image cannot appear in the picture, so the patch waits only for media that can. The build stops
// if the library's code no longer matches, so the patch never silently lapses.
import fs from "node:fs";

// The esbuild plugin, and a way to ask after the build whether the patch was applied.
export function visibleMediaPatch() {
  let applied = false;
  const plugin = {
    name: "only-wait-for-visible-media",
    setup(b) {
      b.onLoad({ filter: /modern-screenshot[\\/]dist[\\/]index\.mjs$/ }, (args) => {
        const code = fs.readFileSync(args.path, "utf8");
        const from = "return Array.from(node.querySelectorAll(selectors)).map((el) => loadMedia(el, options));";
        if (!code.includes(from)) throw new Error("modern-screenshot changed: the visible-media patch no longer applies");
        const to = `return Array.from(node.querySelectorAll(selectors)).filter((el) => {
            const view = el.ownerDocument.defaultView, r = el.getBoundingClientRect();
            if (!el.getClientRects().length || (el.checkVisibility && !el.checkVisibility())) return false;
            const onScreen = r.bottom > 0 && r.right > 0 && r.top < view.innerHeight && r.left < view.innerWidth;
            return onScreen || el.loading !== "lazy" || el.complete;
          }).map((el) => loadMedia(el, options));`;
        applied = true;
        return { contents: code.replace(from, to), loader: "js" };
      });
    },
  };
  return { plugin, applied: () => applied };
}
