export const STAMP = "data-pp";
export const USE = "data-pp-at";
const STAMPED = `[${STAMP}],[${USE}]`;

export const idOf = (element: Element): string => element.getAttribute(STAMP) ?? element.getAttribute(USE) ?? "";

export function stampedFrom(node: Element | null): Element | null {
  return node?.closest(STAMPED) ?? null;
}

export function stampedParent(element: Element): Element | null {
  return stampedFrom(element.parentElement);
}

const shown = (element: Element) => {
  const r = element.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

export function stampedChildren(element: Element): Element[] {
  return [...element.querySelectorAll(STAMPED)].filter((el) => stampedParent(el) === element && shown(el));
}

const boxOf = (element: Element) => element.getBoundingClientRect();
const sameBox = (a: DOMRect, b: DOMRect) =>
  Math.abs(a.left - b.left) <= 1 && Math.abs(a.top - b.top) <= 1 && Math.abs(a.right - b.right) <= 1 && Math.abs(a.bottom - b.bottom) <= 1;
const holds = (outer: DOMRect, inner: DOMRect) =>
  outer.left <= inner.left + 1 && outer.top <= inner.top + 1 && outer.right >= inner.right - 1 && outer.bottom >= inner.bottom - 1;

export function stampedBigger(element: Element): Element | null {
  const own = boxOf(element);
  for (let holder = stampedParent(element); holder; holder = stampedParent(holder)) {
    const box = boxOf(holder);
    if (holds(box, own) && !sameBox(box, own)) return holder;
  }
  return null;
}

function innermost(element: Element): Element {
  const own = boxOf(element);
  const same = stampedChildren(element).find((child) => sameBox(boxOf(child), own));
  return same ? innermost(same) : element;
}

export function stampedSmaller(element: Element): Element | null {
  const own = boxOf(element);
  for (const child of stampedChildren(element)) {
    if (!sameBox(boxOf(child), own)) return innermost(child);
    const deeper = stampedSmaller(child);
    if (deeper) return deeper;
  }
  return null;
}

export function stampedNeighbour(element: Element, step: -1 | 1): Element | null {
  const holder = stampedParent(element);
  const row = holder ? stampedChildren(holder) : [...element.ownerDocument.querySelectorAll(STAMPED)].filter((el) => !stampedParent(el) && shown(el));
  const at = row.indexOf(element);
  return at === -1 ? null : (row[at + step] ?? null);
}

export function stampedAt(doc: Document, x: number, y: number, ours: (node: EventTarget | null) => boolean): Element | null {
  for (const node of doc.elementsFromPoint(x, y)) {
    if (ours(node)) continue;
    const found = stampedFrom(node);
    if (!found) continue;
    const r = found.getBoundingClientRect();
    if (x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 1 && y <= r.bottom + 1) return found;
  }
  return null;
}

const SLACK_SHARE = 0.15;
const SLACK_MAX_PX = 12;

export function holdsArea(r: { left: number; top: number; right: number; bottom: number }, box: { x: number; y: number; w: number; h: number }): boolean {
  const sx = Math.min(SLACK_MAX_PX, box.w * SLACK_SHARE) + 1;
  const sy = Math.min(SLACK_MAX_PX, box.h * SLACK_SHARE) + 1;
  return r.left <= box.x + sx && r.top <= box.y + sy && r.right >= box.x + box.w - sx && r.bottom >= box.y + box.h - sy;
}

export function stampedHolding(doc: Document, box: { x: number; y: number; w: number; h: number }, ours: (node: EventTarget | null) => boolean): Element | null {
  let element = stampedAt(doc, box.x + box.w / 2, box.y + box.h / 2, ours);
  while (element) {
    if (holdsArea(element.getBoundingClientRect(), box)) return element;
    element = stampedParent(element);
  }
  return null;
}

export function seeThroughStamped(doc: Document, ours: (node: EventTarget | null) => boolean): Element[] {
  const view = doc.defaultView;
  if (!view) return [];
  return [...doc.querySelectorAll(STAMPED)].filter((el) => {
    if (ours(el) || !shown(el)) return false;
    const style = view.getComputedStyle(el);
    return style.pointerEvents === "none" && style.visibility !== "hidden";
  });
}

export function stampedAtFrozen(doc: Document, x: number, y: number, ours: (node: EventTarget | null) => boolean, seeThrough: Element[]): Element | null {
  let best = stampedAt(doc, x, y, ours);
  let bestArea = best ? area(best) : Infinity;
  for (const el of seeThrough) {
    if (!el.isConnected) continue;
    const r = el.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
    if (r.width * r.height < bestArea) {
      best = el;
      bestArea = r.width * r.height;
    }
  }
  return best;
}
const area = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width * r.height;
};

export function indexAmongSame(element: Element): number {
  const id = idOf(element).replace(/["\\]/g, "\\$&");
  const all = element.ownerDocument.querySelectorAll(`[${STAMP}="${id}"],[${USE}="${id}"]`);
  return Math.max(0, Array.prototype.indexOf.call(all, element));
}
