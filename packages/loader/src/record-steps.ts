// Records the reviewer's last steps (design.md 5.3, 8.4): clicks, and the keys that act (Enter,
// Space, Escape), on stamped elements. Typed text is never recorded.
//
// A step followed within a second by a request that is not a read (not GET or HEAD) is marked
// `wrote`: replaying a comment only lists such a step, never presses it (rule 6).
import type { StepRecord } from "@pinpointjs/shared";
import { cut } from "./cut";
import type { RingBuffer } from "./ring-buffer";

export const WROTE_WINDOW_MS = 1000;
const ACTING_KEYS = new Set(["Enter", " ", "Escape"]);

// A short plain name for a step: what the element says, cut to 40 characters (the widget's full
// plain names, design.md 6.4, need more code than the loader may carry). The words of separate
// elements get a space between them, as the widget's textOf gives (textContent runs "Sales by month"
// and "Dec 2025" together); a word marked up inside a word is split, which the loader's size allows.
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

// Which one, in page order, among elements with the same id (the anchor's `index`, 7.2).
export function indexAmongSame(element: Element, id: string): number {
  // Inside double quotes only a quote or a backslash needs escaping.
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
      // never in the app's way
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
