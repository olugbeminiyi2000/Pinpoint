import fs from "node:fs";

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
