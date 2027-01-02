import type { StepRecord } from "@pinpointjs/shared";
import { cut } from "./cut";
import type { RingBuffer } from "./ring-buffer";

export const WROTE_WINDOW_MS = 1000;
const ACTING_KEYS = new Set(["Enter", " ", "Escape"]);

export function shortName(element: Element): string {
  let words = element.getAttribute("aria-label") ?? element.getAttribute("title");
  if (words === null) {
    words = "";
    const walk = document.createTreeWalker(element, 4);
    while (walk.nextNode()) words += " " + walk.currentNode.nodeValue;
  }
  const text = words.replace(/\s+/g, " ").trim();
  return cut(text, 40) || element.tagName.toLowerCase();
}

export function indexAmongSame(element: Element, id: string): number {
  const all = element.ownerDocument.querySelectorAll(`[data-pp="${id.replace(/["\\]/g, "\\$&")}"]`);
  return Math.max(0, Array.prototype.indexOf.call(all, element));
}

export type StepRecorder = { onRequest: (method: string) => void };

export function recordSteps(win: Window & typeof globalThis, buffer: RingBuffer<StepRecord>, ours: (node: EventTarget | null) => boolean): StepRecorder {
  let lastAt = -Infinity;
  const add = (kind: StepRecord["kind"], event: Event, key: string | null) => {
    try {
      const target = event.composedPath()[0] ?? event.target;
      if (ours(target) || !(target instanceof win.Element)) return;
      const element = target.closest("[data-pp]");
      const id = element?.getAttribute("data-pp");
      if (!element || !id) return;
      buffer.push({
        kind,
        pp_id: id,
        index: indexAmongSame(element, id),
        name: shortName(element),
        key,
        path: (win.location.pathname + win.location.search).slice(0, 2048),
        wrote: false,
        at: new Date().toISOString(),
      });
      lastAt = Date.now();
    } catch {
    }
  };
  win.addEventListener("click", (event) => add("click", event, null), true);
  win.addEventListener("keydown", (event) => {
    if (ACTING_KEYS.has(event.key) && !event.repeat) add("key", event, event.key === " " ? "Space" : event.key);
  }, true);
  return {
    onRequest: (method) => {
      if (method === "GET" || method === "HEAD") return;
      const step = buffer.last();
      if (step && Date.now() - lastAt <= WROTE_WINDOW_MS) step.wrote = true;
    },
  };
}
