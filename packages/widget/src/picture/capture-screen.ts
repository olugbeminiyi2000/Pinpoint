// The in-page picture of the screen (design.md 7.4), carried over from the pictures spike
// (spikes/pictures/capture.js, D-028 to D-031). It calls modern-screenshot once for what the window
// shows, and repairs the copy where the library alone gets it wrong (each repair was found by
// comparing with Chrome's own screenshot):
//
// 1. Pairing. The library calls `filter` with each original node just before copying it, and
//    `onCloneEachNode` with each copy just after finishing it. Pushing originals on a stack in
//    `filter` and popping in `onCloneEachNode` pairs every original element with its copy exactly.
//    Every repair below needs that pair.
// 2. Form values. The library copies only `value`; a copy needs ticks as `checked`, choices as
//    `selected` and text-area text as its text.
// 3. Scrolled areas. A copy is never scrolled, so a scrolled element's content is moved back with
//    a transform: the page's body for the page's own scroll, and for any other scrolled element a
//    copy-only box wrapped around its content, so the content keeps its paint order. A transform
//    makes an element the reference box for the fixed and absolute elements inside it, and sticky
//    elements do not stick in an unscrolled copy, so: a fixed or absolute element placed against a
//    box outside a scrolled area moves, in the copy, into that box; one placed against a moved-back
//    page body is placed by left and top from where its box is live; sticky elements are moved by
//    how far they are stuck right now.
// 4. Top layer. Modal dialogs and open popovers sit above everything, with a ::backdrop. Their
//    copies move to the end of the picture, above everything, with the backdrop drawn in.
// 5. iframes. A page from another site cannot be read by any web page: its copy becomes a labelled
//    box. A page from this site gets its own picture, taken the same way, put in the iframe's box.
// 6. Images from another site that do not allow reading: a labelled placeholder.
// 7. Backgrounds. A page's body background fills its whole window; a copy is given that colour.
// 8. Speed (D-030): only the screen is copied. An element with nothing of itself or its contents on
//    screen keeps its copy (same width and height, so nothing moves) but not its contents.
// 9. Speed: CSS variables are not copied; the values that use them are copied already worked out.
// 10. Text on one line on screen stays on one line, and tables keep their columns (D-031).
// 11. Plain browser controls keep the browser's own look: styles that only repeat its defaults are
//     taken off their copies (D-063).
// WebGL canvases are kept drawable by the loader before the app starts (keep-webgl.ts).
//
// The library is bundled with the visible-media patch (bundle.mjs).
import { domToCanvas } from "modern-screenshot";

const XHTML = "http://www.w3.org/1999/xhtml";

const PLACEHOLDER =
  "data:image/svg+xml;charset=utf-8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><defs><pattern id="p" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="14" fill="#e2e6ec"/></pattern></defs>' +
      '<rect width="200" height="100" fill="#eef0f4"/><rect width="200" height="100" fill="url(#p)"/><text x="100" y="54" font-family="sans-serif" font-size="11" fill="#4a5568" text-anchor="middle">Image from another site</text></svg>',
  );

type Point = { x: number; y: number };
// A box things are placed against in the copy: a live element, a copy-only wrapper of a scrolled
// element's content, or the window (null).
type CopyBox = { el: Element | { wrapperOf: Element } | null; origin: Point };
type Context = { fixedBox: Element | null; absBox: Element | null; copyFixedBox: CopyBox; copyAbsBox: CopyBox; stickies: Element[] };
type Place = { left: number; top: number; width: string; height: string };
// The copies are plain DOM elements the library made; their typing is as loose as the library's.
type Copy = HTMLElement & { options?: HTMLOptionsCollection; src?: string };

const isHtml = (el: Element) => el.namespaceURI === XHTML; // instanceof fails across iframes

// Points in the copy that a change watcher needs (watch-changes.ts): when Pinpoint's own reading of
// the live page is done, and when the copy of the page is complete.
export type CaptureHooks = { readDone?(): void; copied?(): void };

// The screen's pixels for each CSS pixel of the page: the device's pixel ratio times the zoom of
// what the screen shows (a phone zooms out a page made for a wider screen, and the reviewer may zoom
// in). The picture is drawn at this density, so it matches what the screen showed (D-063). It is
// kept low enough that the copy of the window stays within what every browser can draw on one canvas.
// The device's own ratio is read from the `resolution` media query, not `devicePixelRatio`: WebKit
// folds the zoom of a zoomed-out page into `devicePixelRatio` (3 × 0.4 = 1.2 on a phone), while
// Chromium does not; the media query gives the device's ratio in both.
const CANVAS_MAX_PIXELS = 16_000_000;
function deviceRatio(win: Window): number {
  const reported = win.devicePixelRatio || 1;
  const at = (q: string) => typeof win.matchMedia === "function" && win.matchMedia(q).matches;
  if (!at("(min-resolution: 0.1dppx)") || at(`(resolution: ${reported}dppx)`)) return reported; // no media query, or they agree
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

// Copies what a document shows in its window onto a canvas, at the screen's pixel density.
// `skip` leaves Pinpoint's own screen out of the picture.
export async function captureScreen(doc: Document, skip: (node: Node) => boolean, hooks: CaptureHooks = {}): Promise<HTMLCanvasElement> {
  const win = doc.defaultView!;
  const W = win.innerWidth;
  const H = win.innerHeight;
  const root = doc.documentElement;
  const pageScroller = doc.scrollingElement ?? root;
  const css = (el: Element, pseudo?: string) => win.getComputedStyle(el, pseudo);
  // Scroll positions as the screen draws them. Firefox reports a scroll with a fraction of a pixel
  // (5.9 after centring an element) but draws the page scrolled by the whole CSS pixel below it (5),
  // at every pixel density; Chromium and WebKit report whole pixels. The copy is moved back by what
  // was drawn (D-063). The small allowance keeps a value a hair under a whole pixel on that pixel.
  const onPixels = (v: number) => Math.floor(v + 0.001);
  const scrollX = onPixels(win.scrollX);
  const scrollY = onPixels(win.scrollY);
  const scrollLeft = (el: Element) => onPixels(el.scrollLeft);
  const scrollTop = (el: Element) => onPixels(el.scrollTop);

  // ---------- Before copying: read what the copy will need from the live page ----------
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
  // Where content placed against a box starts on the live screen; it scrolls with the box's content.
  const origin = (el: Element | null, fixed: boolean): Point => {
    if (!el) return fixed ? { x: 0, y: 0 } : { x: -scrollX, y: -scrollY };
    const o = paddingOrigin(el);
    return scrolled(el) ? { x: o.x - scrollLeft(el), y: o.y - scrollTop(el) } : o;
  };
  // In the copy, a scrolled element's content sits in the wrapper, at its content box, moved back.
  const wrapperBox = (el: Element): CopyBox => {
    const o = paddingOrigin(el);
    const cs = css(el);
    return { el: { wrapperOf: el }, origin: { x: o.x + parseFloat(cs.paddingLeft) - scrollLeft(el), y: o.y + parseFloat(cs.paddingTop) - scrollTop(el) } };
  };
  const placeAt = new Map<Element, Place>();
  const sticky: [Element, Element[]][] = [];
  const topLayer: Element[] = [];
  const ownFrames: HTMLIFrameElement[] = [];
  const escapes = new Map<Element, Element | null>(); // live element -> the live box its copy moves into
  const emptied = new Set<Node>();
  const onScreen = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.right > 0 && r.top < H && r.left < W;
  };
  // Returns whether anything of the element or its contents is on screen.
  const walk = (el: Element, c: Context): boolean => {
    if (skip(el)) return false;
    const cs = css(el);
    if (cs.display === "none") return false;
    if (isTopLayer(el)) {
      topLayer.push(el);
      // Inside the top layer everything is placed relative to it, as on the live page.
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
        // Its box is outside the scrolled area: its copy moves into that box's copy.
        escapes.set(el, liveBox);
        if (!liveBox && !fixed && pageScrolled) placeAt.set(el, { left: parseFloat(cs.left) - scrollX, top: parseFloat(cs.top) - scrollY, width: cs.width, height: cs.height });
      } else if (liveBox !== copyBox.el) {
        const a = origin(liveBox, fixed);
        const b = copyBox.origin;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        // Placed by left and top in the copy, whichever sides the page used: the browser reports
        // the used left and top of a positioned element, so this keeps its box exactly.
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
        // another site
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
    // In the copy a moved-back box is a reference box for everything inside it.
    if (scrolled(el)) next.copyFixedBox = next.copyAbsBox = wrapperBox(el);
    else if (el === doc.body && pageScrolled) next.copyFixedBox = next.copyAbsBox = { el, origin: paddingOrigin(el) };
    let shown = onScreen(el) || cs.position === "fixed" || cs.position === "sticky";
    const kids = flatChildren(el).map((k) => [k, walk(k, next)] as const);
    // An element with no box of its own (a drop-down's options) cannot be judged by where it is,
    // so it is never emptied.
    for (const [k, kidShown] of kids) {
      if (!kidShown && !skip(k) && !css(k).display.startsWith("inline") && k.childNodes.length && k.getClientRects().length) emptied.add(k);
    }
    for (const [, kidShown] of kids) shown = shown || kidShown;
    return shown;
  };
  walk(root, { fixedBox: null, absBox: null, copyFixedBox: { el: null, origin: { x: 0, y: 0 } }, copyAbsBox: { el: null, origin: { x: 0, y: 0 } }, stickies: [] });

  // Sticky elements: how far each is stuck now. Measured by unsticking them all for one moment;
  // the page is restored before the browser draws again, so nothing visibly changes.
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
      // An outer sticky element's move already carries this one.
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
  // Nothing below changes the live page; the sticky elements above were put back as they were.
  hooks.readDone?.();

  // iframes showing this site: their own pictures, taken first, the same way.
  const framePictures = new Map<Element, string>();
  for (const f of ownFrames) {
    const c = await captureScreen(f.contentDocument!, skip);
    framePictures.set(f, c.toDataURL("image/png"));
  }

  // ---------- Copying, with the repairs ----------
  const stack: Node[] = [];
  const paired = new WeakSet<Node>();
  const lateRepairs: (() => void)[] = [];
  const copyOf = new Map<Element, Copy>();
  // A table's columns stay where they are on screen: the copy is set to fixed layout, with a column
  // list holding each column's width on screen, measured on the first row with no merged cells.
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
  // Text that sits on one line on screen must stay on one line in the copy: the picture's text can
  // come out a fraction wider, and a fraction is enough to push the last word to a new line.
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
  // Browser-drawn controls (repair 11): a plain drop-down, text box or button is drawn by the browser
  // in its own look until the page styles it. The library writes the control's background and border
  // on the copy even where they only repeat the browser's defaults (it writes a whole group when one
  // of its properties differs), and WebKit then draws the copy as a styled control, with a black
  // frame. A style that only repeats the default is taken off the copy. The defaults are read where
  // the library reads its own: a fresh element of the same kind in the library's helper frame, so the
  // live page is not touched.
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
    if (cs.appearance === "none") return; // styled by the page: copied as it is
    const base = defaultsOf(live);
    if (!base) return;
    const drawn = [...copy.style].filter((p) => /^(background|border|outline)/.test(p));
    for (const p of drawn) if (base.get(p) === cs.getPropertyValue(p) && !copy.style.getPropertyPriority(p)) copy.style.removeProperty(p);
    // A focus ring is drawn in the browser's own focus colour, which it reports as plain text colour.
    if (cs.outlineStyle === "auto" && base.get("outline-color") === cs.outlineColor && win.CSS?.supports?.("outline-color", "-webkit-focus-ring-color"))
      copy.style.outlineColor = "-webkit-focus-ring-color";
    if (firefox && !["border-top-style", "border-top-width", "border-top-left-radius"].some((p) => base.get(p) !== cs.getPropertyValue(p))) firefoxLook(live, copy, cs);
  };
  // Firefox draws every control in a picture with its plain fallback look (a 2 px bevelled border,
  // square corners, no drop-down arrow), which is also what it reports, while the screen shows its own
  // look: a 1 px border in the reported border colour, corners rounded 4 px, and a drop-down's
  // chevron, 8 × 5 px, in the text colour, 6 px inside its right edge. A plain control's copy is
  // given that look, keeping its size.
  const firefox = !!win.CSS?.supports?.("-moz-appearance", "none");
  const FIREFOX_TEXT_INPUTS = /^(text|search|email|password|number|tel|url|)$/;
  const firefoxLook = (live: Element, copy: Copy, cs: CSSStyleDeclaration) => {
    const tag = live.tagName;
    const type = tag === "INPUT" ? (live as HTMLInputElement).type : "";
    if (tag === "INPUT" && !FIREFOX_TEXT_INPUTS.test(type) && !/^(button|submit|reset)$/.test(type)) return; // ticks and others: their own drawing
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
      // Replaced by a plain box with the iframe's own look: border, size, place in the line.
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
          // Loaded and decoded at once: WebKit otherwise skips a picture whose own place, before
          // the copy is moved back by the page's scroll, is outside the window, and draws it blank.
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
      // Contents of an element with nothing on screen are left out (its copy keeps its size).
      const parent = node.parentNode && node.parentNode.nodeType === 11 ? (node.parentNode as ShadowRoot).host : node.parentNode;
      if (parent && emptied.has(parent)) return false;
      if (node.nodeType === 1 && ((node as Element).id || "").startsWith("__SANDBOX__")) return false; // the library's own helper frame
      if (skip(node)) return false;
      if (node.nodeType !== 3) stack.push(node);
      return true;
    },
    onCloneEachNode: (copy: Node) => {
      if (paired.has(copy)) return; // an iframe's page is reported twice
      paired.add(copy);
      repair(stack.length ? stack.pop()! : root, copy as Copy);
    },
    onCloneNode: (copy: Node) => {
      copyRoot = copy as Copy;
      hooks.copied?.(); // the whole page is copied; what changes now cannot reach the picture
      for (const r of lateRepairs) r();
    },
  });
}
