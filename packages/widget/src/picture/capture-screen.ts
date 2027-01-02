import { domToCanvas } from "modern-screenshot";

const XHTML = "http://www.w3.org/1999/xhtml";

const PLACEHOLDER =
  "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><defs><pattern id="p" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="14" fill="#e2e6ec"/></pattern></defs>' +
      '<rect width="200" height="100" fill="#eef0f4"/><rect width="200" height="100" fill="url(#p)"/><text x="100" y="54" font-family="sans-serif" font-size="11" fill="#4a5568" text-anchor="middle">Image from another site</text></svg>',
  );

type Point = { x: number; y: number };
type CopyBox = { el: Element | { wrapperOf: Element } | null; origin: Point };
type Context = { fixedBox: Element | null; absBox: Element | null; copyFixedBox: CopyBox; copyAbsBox: CopyBox; stickies: Element[] };
type Place = { left: number; top: number; width: string; height: string };
type Copy = HTMLElement & { options?: HTMLOptionsCollection; src?: string };

const isHtml = (el: Element) => el.namespaceURI === XHTML;

export type CaptureHooks = { readDone?(): void; copied?(): void };

const CANVAS_MAX_PIXELS = 16_000_000;
function deviceRatio(win: Window): number {
  const reported = win.devicePixelRatio || 1;
  const at = (q: string) => typeof win.matchMedia === "function" && win.matchMedia(q).matches;
  if (!at("(min-resolution: 0.1dppx)") || at(`(resolution: ${reported}dppx)`)) return reported;
  let low = 0.1;
  let high = 16;
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    if (at(`(min-resolution: ${mid}dppx)`)) low = mid;
    else high = mid;
  }
  return Math.round(low * 1000) / 1000;
}
export function screenDensity(win: Window): number {
  const zoom = win.visualViewport && win.visualViewport.scale > 0 ? win.visualViewport.scale : 1;
  const wanted = deviceRatio(win) * zoom;
  return Math.min(wanted, Math.sqrt(CANVAS_MAX_PIXELS / Math.max(1, win.innerWidth * win.innerHeight)));
}

export async function captureScreen(doc: Document, skip: (node: Node) => boolean, hooks: CaptureHooks = {}): Promise<HTMLCanvasElement> {
  const win = doc.defaultView!;
  const W = win.innerWidth;
  const H = win.innerHeight;
  const root = doc.documentElement;
  const pageScroller = doc.scrollingElement ?? root;
  const css = (el: Element, pseudo?: string) => win.getComputedStyle(el, pseudo);
  const onPixels = (v: number) => Math.floor(v + 0.001);
  const scrollX = onPixels(win.scrollX);
  const scrollY = onPixels(win.scrollY);
  const scrollLeft = (el: Element) => onPixels(el.scrollLeft);
  const scrollTop = (el: Element) => onPixels(el.scrollTop);

  const flatChildren = (el: Element): Element[] => {
    const out: Element[] = [];
    for (const k of el.shadowRoot ? el.shadowRoot.children : el.children) {
      if (k.tagName === "SLOT" && typeof (k as HTMLSlotElement).assignedElements === "function") out.push(...(k as HTMLSlotElement).assignedElements());
      else out.push(k);
    }
    return out;
  };
  const isTopLayer = (el: Element) => {
    try {
      return el.matches(":modal") || el.matches(":popover-open");
    } catch {
      return false;
    }
  };
  const formsFixedBox = (cs: CSSStyleDeclaration) =>
    cs.transform !== "none" ||
    cs.perspective !== "none" ||
    cs.filter !== "none" ||
    (!!cs.backdropFilter && cs.backdropFilter !== "none") ||
    /paint|layout|strict|content/.test(cs.contain) ||
    /transform|perspective|filter/.test(cs.willChange);
  const scrolled = (el: Element) => isHtml(el) && el !== pageScroller && (el.scrollTop || el.scrollLeft);
  const pageScrolled = win.scrollX || win.scrollY;
  const paddingOrigin = (el: Element): Point => {
    const r = el.getBoundingClientRect();
    return { x: r.left + el.clientLeft, y: r.top + el.clientTop };
  };
  const origin = (el: Element | null, fixed: boolean): Point => {
    if (!el) return fixed ? { x: 0, y: 0 } : { x: -scrollX, y: -scrollY };
    const o = paddingOrigin(el);
    return scrolled(el) ? { x: o.x - scrollLeft(el), y: o.y - scrollTop(el) } : o;
  };
  const wrapperBox = (el: Element): CopyBox => {
    const o = paddingOrigin(el);
    const cs = css(el);
    return { el: { wrapperOf: el }, origin: { x: o.x + parseFloat(cs.paddingLeft) - scrollLeft(el), y: o.y + parseFloat(cs.paddingTop) - scrollTop(el) } };
  };
  const placeAt = new Map<Element, Place>();
  const sticky: [Element, Element[]][] = [];
  const topLayer: Element[] = [];
  const ownFrames: HTMLIFrameElement[] = [];
  const escapes = new Map<Element, Element | null>();
  const emptied = new Set<Node>();
  const onScreen = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.right > 0 && r.top < H && r.left < W;
  };
  const walk = (el: Element, c: Context): boolean => {
    if (skip(el)) return false;
    const cs = css(el);
    if (cs.display === "none") return false;
    if (isTopLayer(el)) {
      topLayer.push(el);
      const own: CopyBox = { el, origin: origin(el, true) };
      const inner: Context = {
        fixedBox: formsFixedBox(cs) ? el : null,
        absBox: el,
        copyFixedBox: formsFixedBox(cs) ? own : { el: null, origin: { x: 0, y: 0 } },
        copyAbsBox: own,
        stickies: [],
      };
      for (const k of flatChildren(el)) walk(k, inner);
      return true;
    }
    if (cs.position === "fixed" || cs.position === "absolute") {
      const fixed = cs.position === "fixed";
      const liveBox = fixed ? c.fixedBox : c.absBox;
      const copyBox = fixed ? c.copyFixedBox : c.copyAbsBox;
      if (copyBox.el && "wrapperOf" in copyBox.el) {
        escapes.set(el, liveBox);
        if (!liveBox && !fixed && pageScrolled) placeAt.set(el, { left: parseFloat(cs.left) - scrollX, top: parseFloat(cs.top) - scrollY, width: cs.width, height: cs.height });
      } else if (liveBox !== copyBox.el) {
        const a = origin(liveBox, fixed);
        const b = copyBox.origin;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        if (dx || dy) placeAt.set(el, { left: parseFloat(cs.left) + dx, top: parseFloat(cs.top) + dy, width: cs.width, height: cs.height });
      }
    } else if (cs.position === "sticky") {
      sticky.push([el, c.stickies.slice()]);
    }
    if (el.tagName === "IFRAME") {
      let inner: Document | null = null;
      try {
        inner = (el as HTMLIFrameElement).contentDocument;
      } catch {
      }
      if (inner?.documentElement) ownFrames.push(el as HTMLIFrameElement);
      return onScreen(el);
    }
    const makesFixedBox = formsFixedBox(cs);
    const makesAbsBox = makesFixedBox || cs.position !== "static";
    const own: CopyBox = { el, origin: origin(el, true) };
    const next: Context = {
      fixedBox: makesFixedBox ? el : c.fixedBox,
      absBox: makesAbsBox ? el : c.absBox,
      copyFixedBox: makesFixedBox ? own : c.copyFixedBox,
      copyAbsBox: makesAbsBox ? own : c.copyAbsBox,
      stickies: cs.position === "sticky" ? [...c.stickies, el] : c.stickies,
    };
    if (scrolled(el)) next.copyFixedBox = next.copyAbsBox = wrapperBox(el);
    else if (el === doc.body && pageScrolled) next.copyFixedBox = next.copyAbsBox = { el, origin: paddingOrigin(el) };
    let shown = onScreen(el) || cs.position === "fixed" || cs.position === "sticky";
    const kids = flatChildren(el).map((k) => [k, walk(k, next)] as const);
    for (const [k, kidShown] of kids) {
      if (!kidShown && !skip(k) && !css(k).display.startsWith("inline") && k.childNodes.length && k.getClientRects().length) emptied.add(k);
    }
    for (const [, kidShown] of kids) shown = shown || kidShown;
    return shown;
  };
  walk(root, { fixedBox: null, absBox: null, copyFixedBox: { el: null, origin: { x: 0, y: 0 } }, copyAbsBox: { el: null, origin: { x: 0, y: 0 } }, stickies: [] });

  const stickyShift = new Map<Element, Point>();
  if (sticky.length) {
    const before = sticky.map(([el]) => el.getBoundingClientRect());
    const saved = sticky.map(([el]) => el.getAttribute("style"));
    for (const [el] of sticky) {
      const style = (el as HTMLElement).style;
      style.setProperty("position", "relative", "important");
      for (const side of ["top", "right", "bottom", "left"]) style.setProperty(side, "auto", "important");
    }
    const after = sticky.map(([el]) => el.getBoundingClientRect());
    sticky.forEach(([el], i) => (saved[i] === null ? el.removeAttribute("style") : el.setAttribute("style", saved[i]!)));
    sticky.forEach(([el, ancestors], i) => {
      let x = before[i]!.left - after[i]!.left;
      let y = before[i]!.top - after[i]!.top;
      for (const a of ancestors) {
        const s = stickyShift.get(a);
        if (s) {
          x -= s.x;
          y -= s.y;
        }
      }
      stickyShift.set(el, { x, y });
    });
  }
  hooks.readDone?.();

  const framePictures = new Map<Element, string>();
  for (const f of ownFrames) {
    const c = await captureScreen(f.contentDocument!, skip);
    framePictures.set(f, c.toDataURL("image/png"));
  }

  const stack: Node[] = [];
  const paired = new WeakSet<Node>();
  const lateRepairs: (() => void)[] = [];
  const copyOf = new Map<Element, Copy>();
  const keepTableColumns = (live: HTMLTableElement, copy: Copy) => {
    if (css(live).tableLayout !== "auto" || !onScreen(live)) return;
    const row = [...live.rows].find((r) => r.cells.length && [...r.cells].every((cell) => cell.colSpan === 1));
    if (!row) return;
    for (const old of copy.querySelectorAll(":scope > colgroup, :scope > col")) old.remove();
    const cols = doc.createElement("colgroup");
    for (const cell of row.cells) {
      const col = doc.createElement("col");
      col.style.width = cell.getBoundingClientRect().width + "px";
      cols.append(col);
    }
    const caption = copy.querySelector(":scope > caption");
    if (caption) caption.after(cols);
    else copy.prepend(cols);
    copy.style.tableLayout = "fixed";
    copy.style.width = live.getBoundingClientRect().width + "px";
  };
  const onOneLine = (el: Element) => {
    if (!/^(normal|pre-line|pre-wrap|break-spaces)$/.test(css(el).whiteSpace)) return false;
    if (![...el.childNodes].some((n) => n.nodeType === 3 && (n as Text).data.trim())) return false;
    const range = doc.createRange();
    range.selectNodeContents(el);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
    if (!rects.length) return false;
    const first = rects[0]!;
    return rects.every((r) => (r.top + r.bottom) / 2 > first.top && (r.top + r.bottom) / 2 < first.bottom);
  };
  let copyRoot: Copy | null = null;
  const prependTranslate = (copy: Copy, x: number, y: number) => {
    const t = copy.style.transform;
    copy.style.transform = `translate(${x}px, ${y}px)` + (t && t !== "none" ? " " + t : "");
  };
  const defaults = new Map<string, Map<string, string>>();
  const defaultsOf = (live: Element): Map<string, string> | null => {
    const type = live.tagName === "INPUT" ? (live as HTMLInputElement).type : "";
    const key = live.tagName + ":" + type;
    const known = defaults.get(key);
    if (known) return known;
    const helper = doc.querySelector<HTMLIFrameElement>('iframe[id^="__SANDBOX__"]')?.contentWindow;
    if (!helper?.document.body) return null;
    const fresh = helper.document.createElement(live.tagName);
    if (type) fresh.setAttribute("type", type);
    helper.document.body.append(fresh);
    const cs = helper.getComputedStyle(fresh);
    const values = new Map<string, string>();
    for (let i = 0; i < cs.length; i++) values.set(cs.item(i), cs.getPropertyValue(cs.item(i)));
    fresh.remove();
    defaults.set(key, values);
    return values;
  };
  const keepNativeLook = (live: Element, copy: Copy) => {
    const cs = css(live);
    if (cs.appearance === "none") return;
    const base = defaultsOf(live);
    if (!base) return;
    const drawn = [...copy.style].filter((p) => /^(background|border|outline)/.test(p));
    for (const p of drawn) if (base.get(p) === cs.getPropertyValue(p) && !copy.style.getPropertyPriority(p)) copy.style.removeProperty(p);
    if (cs.outlineStyle === "auto" && base.get("outline-color") === cs.outlineColor && win.CSS?.supports?.("outline-color", "-webkit-focus-ring-color"))
      copy.style.outlineColor = "-webkit-focus-ring-color";
    if (firefox && !["border-top-style", "border-top-width", "border-top-left-radius"].some((p) => base.get(p) !== cs.getPropertyValue(p))) firefoxLook(live, copy, cs);
  };
  const firefox = !!win.CSS?.supports?.("-moz-appearance", "none");
  const FIREFOX_TEXT_INPUTS = /^(text|search|email|password|number|tel|url|)$/;
  const firefoxLook = (live: Element, copy: Copy, cs: CSSStyleDeclaration) => {
    const tag = live.tagName;
    const type = tag === "INPUT" ? (live as HTMLInputElement).type : "";
    if (tag === "INPUT" && !FIREFOX_TEXT_INPUTS.test(type) && !/^(button|submit|reset)$/.test(type)) return;
    const style = copy.style;
    style.setProperty("appearance", "none");
    for (const side of ["top", "right", "bottom", "left"]) {
      const width = parseFloat(cs.getPropertyValue(`border-${side}-width`));
      if (!(width > 0)) continue;
      style.setProperty(`border-${side}`, `1px solid ${cs.getPropertyValue(`border-${side}-color`)}`);
      style.setProperty(`padding-${side}`, `${parseFloat(cs.getPropertyValue(`padding-${side}`)) + width - 1}px`);
    }
    style.setProperty("border-radius", "4px");
    if (tag === "SELECT" && !(live as HTMLSelectElement).multiple && (live as HTMLSelectElement).size <= 1) {
      const chevron = `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="5" viewBox="0 0 8 5"><path d="M.75.75 4 4 7.25.75" fill="none" stroke="${cs.color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      style.setProperty("background-image", `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(chevron)}")`);
      style.setProperty("background-repeat", "no-repeat");
      style.setProperty("background-position", "right 6px center");
    }
  };
  const repair = (liveNode: Node, copy: Copy) => {
    if (liveNode.nodeType !== 1) return;
    const live = liveNode as Element;
    copyOf.set(live, copy);
    if (/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(live.tagName) && isHtml(live) && copy.nodeType === 1) keepNativeLook(live, copy);
    if (escapes.has(live))
      lateRepairs.push(() => {
        const box = escapes.get(live);
        (box ? copyOf.get(box)! : copyRoot!).append(copy);
      });
    const tag = live.tagName;
    if (tag === "INPUT" && ((live as HTMLInputElement).type === "checkbox" || (live as HTMLInputElement).type === "radio")) {
      if ((live as HTMLInputElement).checked) copy.setAttribute("checked", "");
      else copy.removeAttribute("checked");
    } else if (tag === "SELECT") {
      [...(live as HTMLSelectElement).options].forEach((o, i) => {
        const c = copy.options ? copy.options[i] : null;
        if (c) {
          if (o.selected) c.setAttribute("selected", "");
          else c.removeAttribute("selected");
        }
      });
    } else if (tag === "TEXTAREA") {
      copy.textContent = (live as HTMLTextAreaElement).value;
    } else if (tag === "IFRAME") {
      lateRepairs.push(() => {
        const cs = css(live);
        const own = framePictures.get(live);
        const box = doc.createElement(own ? "img" : "div");
        for (const p of ["display", "vertical-align", "margin", "border", "border-radius", "box-shadow", "float", "position", "inset", "z-index", "transform", "opacity"])
          box.style.setProperty(p, cs.getPropertyValue(p));
        box.style.boxSizing = "border-box";
        box.style.width = (live as HTMLElement).offsetWidth + "px";
        box.style.height = (live as HTMLElement).offsetHeight + "px";
        if (own) {
          (box as HTMLImageElement).decoding = "sync";
          (box as HTMLImageElement).loading = "eager";
          (box as HTMLImageElement).src = own;
          box.style.padding = cs.padding;
        } else {
          box.style.display = "flex";
          box.style.alignItems = "center";
          box.style.justifyContent = "center";
          box.style.background = "repeating-linear-gradient(45deg, #eef0f4 0 10px, #e2e6ec 10px 20px)";
          box.style.color = "#4a5568";
          box.style.font = "12px system-ui, sans-serif";
          box.style.textAlign = "center";
          box.textContent = "Page from another site (browsers do not allow copying it)";
        }
        copy.replaceWith(box);
      });
    }
    if (copy.nodeType === 1 && onOneLine(live)) copy.style.whiteSpace = "nowrap";
    if (tag === "TABLE" && copy.nodeType === 1) keepTableColumns(live as HTMLTableElement, copy);
    if (live === doc.body && pageScrolled) prependTranslate(copy, -scrollX, -scrollY);
    if (scrolled(live)) {
      const cs = css(live);
      const wrap = doc.createElement("div");
      while (copy.firstChild) wrap.append(copy.firstChild);
      for (const p of [
        "display", "flex-direction", "flex-wrap", "align-items", "align-content", "justify-content", "justify-items",
        "row-gap", "column-gap", "grid-template-columns", "grid-template-rows", "grid-template-areas", "grid-auto-flow", "grid-auto-rows", "grid-auto-columns",
      ])
        wrap.style.setProperty(p, cs.getPropertyValue(p));
      if (wrap.style.display.startsWith("inline-")) wrap.style.display = wrap.style.display.slice(7);
      if (!/flex|grid/.test(cs.display)) wrap.style.display = "block";
      copy.style.display = cs.display.startsWith("inline") ? "inline-block" : "block";
      wrap.style.minHeight = live.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) + "px";
      wrap.style.transform = `translate(${-scrollLeft(live)}px, ${-scrollTop(live)}px)`;
      copy.append(wrap);
    }
    const m = placeAt.get(live);
    if (m) {
      copy.style.left = m.left + "px";
      copy.style.top = m.top + "px";
      copy.style.right = "auto";
      copy.style.bottom = "auto";
      copy.style.width = m.width;
      copy.style.height = m.height;
    }
    const s = stickyShift.get(live);
    if (s) {
      copy.style.position = "relative";
      for (const side of ["top", "right", "bottom", "left"] as const) copy.style[side] = "auto";
      if (s.x || s.y) prependTranslate(copy, s.x, s.y);
    }
    if (topLayer.includes(live)) {
      lateRepairs.push(() => {
        const backdrop = css(live, "::backdrop");
        const b = doc.createElement("div");
        b.style.cssText =
          `position:fixed;left:0;top:0;width:${W}px;height:${H}px;z-index:2147483646;` +
          `background:${backdrop.background};opacity:${backdrop.opacity};backdrop-filter:${backdrop.backdropFilter}`;
        copyRoot!.append(b);
        copy.style.zIndex = "2147483647";
        copyRoot!.append(copy);
      });
    }
  };

  const realProperties = [...css(root)].filter((name) => !name.startsWith("--"));
  const clear = "rgba(0, 0, 0, 0)";
  const rootBg = css(root).backgroundColor;
  const bodyBg = doc.body ? css(doc.body).backgroundColor : clear;
  return domToCanvas(root, {
    scale: screenDensity(win),
    width: W,
    height: H,
    backgroundColor: rootBg !== clear ? rootBg : bodyBg !== clear ? bodyBg : "#ffffff",
    fetch: { placeholderImage: PLACEHOLDER },
    includeStyleProperties: realProperties,
    filter: (node: Node) => {
      const parent = node.parentNode && node.parentNode.nodeType === 11 ? (node.parentNode as ShadowRoot).host : node.parentNode;
      if (parent && emptied.has(parent)) return false;
      if (node.nodeType === 1 && ((node as Element).id || "").startsWith("__SANDBOX__")) return false;
      if (skip(node)) return false;
      if (node.nodeType !== 3) stack.push(node);
      return true;
    },
    onCloneEachNode: (copy: Node) => {
      if (paired.has(copy)) return;
      paired.add(copy);
      repair(stack.length ? stack.pop()! : root, copy as Copy);
    },
    onCloneNode: (copy: Node) => {
      copyRoot = copy as Copy;
      hooks.copied?.();
      for (const r of lateRepairs) r();
    },
  });
}
