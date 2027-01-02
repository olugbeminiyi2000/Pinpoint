import { captureScreen, screenDensity } from "../../../packages/widget/src/picture/capture-screen";
import { copyWhileStill, visibleArea } from "../../../packages/widget/src/picture/take-pictures";

type Box = { x: number; y: number; w: number; h: number };
export type InPageResult = { picture: string; cssWidth: number; rects: Record<string, Box | null>; ms: number };
export type ChangeMode = "still" | "once" | "always";
export type ChangeResult = { mode: ChangeMode; mixed: boolean; tries: number; changes: number };

declare global {
  interface Window {
    pictureCheck: (targets: string[]) => Promise<InPageResult>;
    changeCheck: (mode: ChangeMode) => Promise<ChangeResult>;
  }
}

function onScreen(selector: string, seen: { x: number; y: number; width: number; height: number }): Box | null {
  const el = document.querySelector(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const x = Math.max(seen.x, r.left);
  const y = Math.max(seen.y, r.top);
  const w = Math.min(seen.x + seen.width, r.right) - x;
  const h = Math.min(seen.y + seen.height, r.bottom) - y;
  return w > 4 && h > 4 ? { x: x - seen.x, y: y - seen.y, w, h } : null;
}

window.pictureCheck = async (targets) => {
  const seen = visibleArea(window);
  const rects = Object.fromEntries(targets.map((t) => [t, onScreen(t, seen)]));
  const start = performance.now();
  const copy = await captureScreen(document, () => false);
  const ms = performance.now() - start;
  const dpr = screenDensity(window);
  const shown = document.createElement("canvas");
  shown.width = Math.round(seen.width * dpr);
  shown.height = Math.round(seen.height * dpr);
  shown.getContext("2d")!.drawImage(copy, seen.x * dpr, seen.y * dpr, seen.width * dpr, seen.height * dpr, 0, 0, shown.width, shown.height);
  return { picture: shown.toDataURL("image/png"), cssWidth: seen.width, rects, ms };
};

window.changeCheck = async (mode) => {
  const figure = document.createElement("p");
  figure.textContent = "Orders today: 100";
  figure.style.cssText = "position: fixed; top: 8px; left: 8px; margin: 0; padding: 4px 8px; background: #fff; font: 16px sans-serif";
  document.body.append(figure);
  let changes = 0;
  const change = () => (figure.textContent = `Orders today: ${100 + ++changes}`);
  const helperAdded = (records: MutationRecord[]) =>
    records.some((r) => [...r.addedNodes].some((n) => n.nodeType === 1 && (n as Element).id.startsWith("__SANDBOX__")));
  const reacting = new MutationObserver((records) => {
    if (mode !== "still" && helperAdded(records) && (mode === "always" || changes === 0)) change();
  });
  reacting.observe(document.body, { childList: true });
  try {
    const { mixed, tries } = await copyWhileStill(document, () => false);
    return { mode, mixed, tries, changes };
  } finally {
    reacting.disconnect();
    figure.remove();
  }
};
