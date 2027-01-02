import { holdsArea, seeThroughStamped, stampedAt, stampedAtFrozen, stampedBigger, stampedHolding, stampedNeighbour, stampedSmaller, stampedFrom } from "./stamped";

const EXCLUDED = "head,script,style,link,meta,template,noscript,[hidden],[data-pinpoint-ui],pinpoint-widget,pinpoint-launcher";

export function targetsFor(standalone: boolean, ours: (node: EventTarget | null) => boolean) {
  if (!standalone) return {
    from: stampedFrom,
    at: (doc: Document, x: number, y: number) => stampedAt(doc, x, y, ours),
    bigger: stampedBigger,
    smaller: stampedSmaller,
    neighbour: stampedNeighbour,
    holding: (doc: Document, box: { x: number; y: number; w: number; h: number }) => stampedHolding(doc, box, ours),
    seeThrough: (doc: Document) => seeThroughStamped(doc, ours),
    frozenAt: (doc: Document, x: number, y: number, through: Element[]) => stampedAtFrozen(doc, x, y, ours, through),
  };

  const from = (node: Element | null): Element | null => {
    if (!node || node.tagName === "HTML" || node.closest(EXCLUDED) || ours(node)) return null;
    return node.closest("svg") ?? node;
  };
  const visible = (el: Element) => {
    const r = el.getBoundingClientRect();
    const style = el.ownerDocument.defaultView?.getComputedStyle(el);
    return r.width > 0 && r.height > 0 && style?.visibility !== "hidden" && style?.visibility !== "collapse";
  };
  const children = (el: Element): Element[] => [...el.children].filter((child) => from(child) === child && visible(child));
  const at = (doc: Document, x: number, y: number): Element | null => {
    for (const node of doc.elementsFromPoint(x, y)) {
      const el = from(node);
      if (!el || !visible(el)) continue;
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return el;
    }
    return null;
  };
  const bigger = (el: Element): Element | null => {
    const own = el.getBoundingClientRect();
    for (let parent = el.parentElement; parent; parent = parent.parentElement) {
      if (from(parent) !== parent || !visible(parent)) continue;
      const r = parent.getBoundingClientRect();
      if (holdsArea(r, { x: own.left, y: own.top, w: own.width, h: own.height }) && (r.width > own.width + 1 || r.height > own.height + 1)) return parent;
    }
    return null;
  };
  const holding = (doc: Document, box: { x: number; y: number; w: number; h: number }): Element | null => {
    let el = at(doc, box.x + box.w / 2, box.y + box.h / 2);
    while (el) {
      if (holdsArea(el.getBoundingClientRect(), box)) return el;
      el = from(el.parentElement);
    }
    return null;
  };
  return {
    from, at, bigger, holding,
    smaller: (el: Element): Element | null => children(el)[0] ?? null,
    neighbour: (el: Element, step: -1 | 1): Element | null => {
      const row = el.parentElement ? children(el.parentElement) : [];
      const index = row.indexOf(el);
      return index < 0 ? null : row[index + step] ?? null;
    },
    seeThrough: (doc: Document): Element[] => [...doc.body.querySelectorAll("*")].filter((el) => from(el) === el && visible(el) && doc.defaultView?.getComputedStyle(el).pointerEvents === "none"),
    frozenAt: (doc: Document, x: number, y: number, through: Element[]): Element | null => {
      let best = at(doc, x, y);
      let size = best ? best.getBoundingClientRect().width * best.getBoundingClientRect().height : Infinity;
      for (const el of through) {
        if (!el.isConnected) continue;
        const r = el.getBoundingClientRect();
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom && r.width * r.height < size) {
          best = el;
          size = r.width * r.height;
        }
      }
      return best;
    },
  };
}
