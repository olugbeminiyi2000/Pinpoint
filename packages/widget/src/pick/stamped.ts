// Finding stamped elements: the boxes that carry an id from the build (design.md 4.2). Only they
// can be picked, since only they lead back to the code.
//
// Two kinds of element carry an id:
// - `data-pp`: an element written in the app's own code (`<div>`, `<button>`);
// - `data-pp-at`: an element drawn by a library component (a menu item, a dialog), which passed
//   on the id of the place the app used that component. Library menus and pop-ups often hold no
//   element of the app's own at all, so without these they could not be picked (D-049).

export const STAMP = "data-pp";
export const USE = "data-pp-at";
const STAMPED = `[${STAMP}],[${USE}]`;

// The id an element carries: its own, else the place its library component was used.
export const idOf = (element: Element): string => element.getAttribute(STAMP) ?? element.getAttribute(USE) ?? "";

export function stampedFrom(node: Element | null): Element | null {
  return node?.closest(STAMPED) ?? null;
}

// The stamped element that holds this one ("the whole card", Arrow up while picking).
export function stampedParent(element: Element): Element | null {
  return stampedFrom(element.parentElement);
}

// Shown on the screen: an element with no box cannot be outlined.
const shown = (element: Element) => {
  const r = element.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

// The stamped elements directly inside this one, in page order, leaving out any with no box.
export function stampedChildren(element: Element): Element[] {
  return [...element.querySelectorAll(STAMPED)].filter((el) => stampedParent(el) === element && shown(el));
}

// Boxes on the screen, compared to the pixel.
const boxOf = (element: Element) => element.getBoundingClientRect();
const sameBox = (a: DOMRect, b: DOMRect) =>
  Math.abs(a.left - b.left) <= 1 && Math.abs(a.top - b.top) <= 1 && Math.abs(a.right - b.right) <= 1 && Math.abs(a.bottom - b.bottom) <= 1;
const holds = (outer: DOMRect, inner: DOMRect) =>
  outer.left <= inner.left + 1 && outer.top <= inner.top + 1 && outer.right >= inner.right - 1 && outer.bottom >= inner.bottom - 1;

// Arrow up: the nearest holder that is visibly bigger and around this one. Holders drawn exactly
// over it ("Menu positioner" around a menu) would look like no move at all, and a holder whose box
// is elsewhere (a menu's portal: a strip below the page, its menu placed on the screen by itself)
// would put the outline somewhere unrelated. Both are passed over (D-051).
export function stampedBigger(element: Element): Element | null {
  const own = boxOf(element);
  for (let holder = stampedParent(element); holder; holder = stampedParent(holder)) {
    const box = boxOf(holder);
    if (holds(box, own) && !sameBox(box, own)) return holder;
  }
  return null;
}

// The innermost of elements drawn exactly over one another: the one a click there would select.
function innermost(element: Element): Element {
  const own = boxOf(element);
  const same = stampedChildren(element).find((child) => sameBox(boxOf(child), own));
  return same ? innermost(same) : element;
}

// Arrow down, with no way back to follow: the first element inside that is visibly smaller,
// passing through any drawn exactly over this one, and settling on the innermost of its own box.
export function stampedSmaller(element: Element): Element | null {
  const own = boxOf(element);
  for (const child of stampedChildren(element)) {
    if (!sameBox(boxOf(child), own)) return innermost(child);
    const deeper = stampedSmaller(child);
    if (deeper) return deeper;
  }
  return null;
}

// The element before or after this one among those with the same holder (Arrow left and right).
export function stampedNeighbour(element: Element, step: -1 | 1): Element | null {
  const holder = stampedParent(element);
  const row = holder ? stampedChildren(holder) : [...element.ownerDocument.querySelectorAll(STAMPED)].filter((el) => !stampedParent(el) && shown(el));
  const at = row.indexOf(element);
  return at === -1 ? null : (row[at + step] ?? null);
}

// The stamped element under a point of the screen, looking through Pinpoint's own screen.
//
// Only one whose box holds the point counts. An open menu lays an invisible sheet over the whole
// page to catch clicks outside it; the sheet has no id, and the stamped element holding it is the
// menu's portal, a strip below the page. Taking that put the outline and its label in a corner
// (D-052). Such a find is looked through, to the elements beneath it.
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

// How far a dragged area may run past an element's edges and still be held by it (D-058). A drag
// is never exact: one drawn around a table row runs a few pixels past its ends. Asking for the
// whole area gave the page's outermost box. Each side may run over by 15% of the area's size that
// way, and never more than 12 pixels: a thin row allows its few pixels, a wide area no more than a
// slip of the hand.
const SLACK_SHARE = 0.15;
const SLACK_MAX_PX = 12;

export function holdsArea(r: { left: number; top: number; right: number; bottom: number }, box: { x: number; y: number; w: number; h: number }): boolean {
  const sx = Math.min(SLACK_MAX_PX, box.w * SLACK_SHARE) + 1;
  const sy = Math.min(SLACK_MAX_PX, box.h * SLACK_SHARE) + 1;
  return r.left <= box.x + sx && r.top <= box.y + sy && r.right >= box.x + box.w - sx && r.bottom >= box.y + box.h - sy;
}

// The smallest stamped element that holds a dragged area on the screen: from the one under the
// area's middle, outward until one holds it, a slip of the hand allowed.
export function stampedHolding(doc: Document, box: { x: number; y: number; w: number; h: number }, ours: (node: EventTarget | null) => boolean): Element | null {
  let element = stampedAt(doc, box.x + box.w / 2, box.y + box.h / 2, ours);
  while (element) {
    if (holdsArea(element.getBoundingClientRect(), box)) return element;
    element = stampedParent(element);
  }
  return null;
}

// Stamped elements the mouse passes through (`pointer-events: none`), shown on the screen (D-186).
// The browser leaves them out of what is under a point. A chart library draws its tooltip that way,
// so the tooltip never gets in the way of hovering the chart; on a frozen page it is just what the
// reviewer wants to choose. Read once, as the page freezes: nothing on it changes while frozen.
export function seeThroughStamped(doc: Document, ours: (node: EventTarget | null) => boolean): Element[] {
  const view = doc.defaultView;
  if (!view) return [];
  return [...doc.querySelectorAll(STAMPED)].filter((el) => {
    if (ours(el) || !shown(el)) return false;
    const style = view.getComputedStyle(el);
    return style.pointerEvents === "none" && style.visibility !== "hidden";
  });
}

// On a frozen page: what is under the point, the see-through elements included. The smallest that
// holds the point wins, so a tooltip's row is chosen over the chart beneath it, and a see-through
// layer over the whole page never hides the button under it.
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

// Which one, in page order, among elements with the same id (rows of a table, cards of a list).
export function indexAmongSame(element: Element): number {
  const id = idOf(element).replace(/["\\]/g, "\\$&");
  const all = element.ownerDocument.querySelectorAll(`[${STAMP}="${id}"],[${USE}="${id}"]`);
  return Math.max(0, Array.prototype.indexOf.call(all, element));
}
