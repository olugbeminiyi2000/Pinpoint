async ({ targets, outline, padding, maxWidth, debug, prune = true, skipVariables = true, keepLines = true, keepColumns = true, inspect = null }) => {
  const ms = window.modernScreenshot;
  const dpr = devicePixelRatio;
  const XHTML = "http://www.w3.org/1999/xhtml";
  const isHtml = (el) => el.namespaceURI === XHTML;
  const report = { pruned: 0, keptOnOneLine: 0, tablesKept: 0, readMs: 0, pairs: 0, pairMismatches: [], formFixed: 0, moved: 0, escaped: 0, stickyMoved: 0, topLayer: 0, scrollAreas: 0, otherSiteFrames: 0, ownFrames: 0, leftOnStack: 0, checkedElements: 0 };
  const t0 = performance.now();

  const placeholder = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><defs><pattern id="p" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="14" fill="#e2e6ec"/></pattern></defs>' +
    '<rect width="200" height="100" fill="#eef0f4"/><rect width="200" height="100" fill="url(#p)"/><text x="100" y="54" font-family="sans-serif" font-size="11" fill="#4a5568" text-anchor="middle">Image from another site</text></svg>');

  async function copyScreen(doc) {
    const readStart = performance.now();
    const win = doc.defaultView;
    const W = win.innerWidth, H = win.innerHeight;
    const root = doc.documentElement, pageScroller = doc.scrollingElement || root;
    const css = (el, pseudo) => win.getComputedStyle(el, pseudo);

    const flatChildren = (el) => {
      const out = [];
      for (const k of el.shadowRoot ? el.shadowRoot.children : el.children) {
        if (k.tagName === "SLOT" && typeof k.assignedElements === "function") out.push(...k.assignedElements());
        else out.push(k);
      }
      return out;
    };
    const isTopLayer = (el) => { try { return el.matches(":modal") || el.matches(":popover-open"); } catch { return false; } };
    const formsFixedBox = (cs) =>
      cs.transform !== "none" || cs.perspective !== "none" || cs.filter !== "none" ||
      (cs.backdropFilter && cs.backdropFilter !== "none") ||
      /paint|layout|strict|content/.test(cs.contain) || /transform|perspective|filter/.test(cs.willChange);
    const scrolled = (el) => isHtml(el) && el !== pageScroller && (el.scrollTop || el.scrollLeft);
    const pageScrolled = win.scrollX || win.scrollY;
    const paddingOrigin = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + el.clientLeft, y: r.top + el.clientTop }; };
    const origin = (el, fixed) => {
      if (!el) return fixed ? { x: 0, y: 0 } : { x: -win.scrollX, y: -win.scrollY };
      const o = paddingOrigin(el);
      return scrolled(el) ? { x: o.x - el.scrollLeft, y: o.y - el.scrollTop } : o;
    };
    const wrapperBox = (el) => {
      const o = paddingOrigin(el), cs = css(el);
      return { el: { wrapperOf: el }, origin: { x: o.x + parseFloat(cs.paddingLeft) - el.scrollLeft, y: o.y + parseFloat(cs.paddingTop) - el.scrollTop } };
    };
    const placeAt = new Map();
    const sticky = [];
    const topLayer = [];
    const ownFrames = [];
    const escapes = new Map();
    const emptied = new Set();
    const onScreen = (el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.right > 0 && r.top < H && r.left < W; };
    const walk = (el, c) => {
      const cs = css(el);
      if (cs.display === "none") return false;
      report.checkedElements++;
      if (isTopLayer(el)) {
        topLayer.push(el);
        const own = { el, origin: origin(el, true) };
        const inner = { fixedBox: formsFixedBox(cs) ? el : null, absBox: el, copyFixedBox: formsFixedBox(cs) ? own : { el: null, origin: { x: 0, y: 0 } }, copyAbsBox: own, stickies: [] };
        for (const k of flatChildren(el)) walk(k, inner);
        return true;
      }
      if (cs.position === "fixed" || cs.position === "absolute") {
        const fixed = cs.position === "fixed";
        const liveBox = fixed ? c.fixedBox : c.absBox, copyBox = fixed ? c.copyFixedBox : c.copyAbsBox;
        if (copyBox.el && copyBox.el.wrapperOf) {
          escapes.set(el, liveBox);
          if (!liveBox && !fixed && pageScrolled) placeAt.set(el, { left: parseFloat(cs.left) - win.scrollX, top: parseFloat(cs.top) - win.scrollY, width: cs.width, height: cs.height });
        } else if (liveBox !== copyBox.el) {
          const a = origin(liveBox, fixed), b = copyBox.origin;
          const dx = a.x - b.x, dy = a.y - b.y;
          if (dx || dy) placeAt.set(el, { left: parseFloat(cs.left) + dx, top: parseFloat(cs.top) + dy, width: cs.width, height: cs.height });
        }
      } else if (cs.position === "sticky") {
        sticky.push([el, c.stickies.slice()]);
      }
      if (el.tagName === "IFRAME") {
        let inner = null;
        try { inner = el.contentDocument; } catch { }
        if (inner && inner.documentElement) ownFrames.push(el);
        return onScreen(el);
      }
      const makesFixedBox = formsFixedBox(cs), makesAbsBox = makesFixedBox || cs.position !== "static";
      const own = { el, origin: origin(el, true) };
      const next = {
        fixedBox: makesFixedBox ? el : c.fixedBox,
        absBox: makesAbsBox ? el : c.absBox,
        copyFixedBox: makesFixedBox ? own : c.copyFixedBox,
        copyAbsBox: makesAbsBox ? own : c.copyAbsBox,
        stickies: cs.position === "sticky" ? [...c.stickies, el] : c.stickies,
      };
      if (scrolled(el)) next.copyFixedBox = next.copyAbsBox = wrapperBox(el);
      else if (el === doc.body && pageScrolled) next.copyFixedBox = next.copyAbsBox = { el, origin: paddingOrigin(el) };
      let shown = onScreen(el) || cs.position === "fixed" || cs.position === "sticky";
      const kids = flatChildren(el).map((k) => [k, walk(k, next)]);
      if (prune) for (const [k, kidShown] of kids) {
        if (!kidShown && !css(k).display.startsWith("inline") && k.childNodes.length && k.getClientRects().length) { emptied.add(k); report.pruned++; }
      }
      for (const [, kidShown] of kids) shown = shown || kidShown;
      return shown;
    };
    walk(root, { fixedBox: null, absBox: null, copyFixedBox: { el: null, origin: { x: 0, y: 0 } }, copyAbsBox: { el: null, origin: { x: 0, y: 0 } }, stickies: [] });

    const stickyShift = new Map();
    if (sticky.length) {
      const before = sticky.map(([el]) => el.getBoundingClientRect());
      const saved = sticky.map(([el]) => el.getAttribute("style"));
      for (const [el] of sticky) {
        el.style.setProperty("position", "relative", "important");
        for (const side of ["top", "right", "bottom", "left"]) el.style.setProperty(side, "auto", "important");
      }
      const after = sticky.map(([el]) => el.getBoundingClientRect());
      sticky.forEach(([el], i) => (saved[i] === null ? el.removeAttribute("style") : el.setAttribute("style", saved[i])));
      sticky.forEach(([el, ancestors], i) => {
        let x = before[i].left - after[i].left, y = before[i].top - after[i].top;
        for (const a of ancestors) { const s = stickyShift.get(a); if (s) { x -= s.x; y -= s.y; } }
        stickyShift.set(el, { x, y });
      });
    }
    if (doc === document) report.readMs = performance.now() - readStart;

    const framePictures = new Map();
    for (const f of ownFrames) {
      const c = await copyScreen(f.contentDocument);
      framePictures.set(f, c.toDataURL("image/png"));
      report.ownFrames++;
    }

    const stack = [], paired = new WeakSet(), lateRepairs = [], copyOf = new Map();
    const keepTableColumns = (live, copy) => {
      if (css(live).tableLayout !== "auto" || !onScreen(live)) return;
      const row = [...live.rows].find((r) => r.cells.length && [...r.cells].every((c) => c.colSpan === 1));
      if (!row) return;
      for (const old of copy.querySelectorAll(":scope > colgroup, :scope > col")) old.remove();
      const cols = doc.createElement("colgroup");
      for (const cell of row.cells) {
        const col = doc.createElement("col");
        col.style.width = cell.getBoundingClientRect().width + "px";
        cols.append(col);
      }
      const caption = copy.querySelector(":scope > caption");
      caption ? caption.after(cols) : copy.prepend(cols);
      copy.style.tableLayout = "fixed";
      copy.style.width = live.getBoundingClientRect().width + "px";
      report.tablesKept++;
    };
    const onOneLine = (el) => {
      if (!/^(normal|pre-line|pre-wrap|break-spaces)$/.test(css(el).whiteSpace)) return false;
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) return false;
      const range = doc.createRange();
      range.selectNodeContents(el);
      const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
      if (!rects.length) return false;
      const first = rects[0];
      return rects.every((r) => (r.top + r.bottom) / 2 > first.top && (r.top + r.bottom) / 2 < first.bottom);
    };
    let copyRoot = null;
    const prependTranslate = (copy, x, y) => {
      const t = copy.style.transform;
      copy.style.transform = `translate(${x}px, ${y}px)` + (t && t !== "none" ? " " + t : "");
    };
    const repair = (live, copy) => {
      report.pairs++;
      if (live.nodeType !== 1) return;
      copyOf.set(live, copy);
      if (escapes.has(live)) lateRepairs.push(() => {
        const box = escapes.get(live);
        (box ? copyOf.get(box) : copyRoot).append(copy);
        report.escaped++;
      });
      if (copy.nodeType === 1 && live.tagName !== copy.tagName && !/^(CANVAS|IFRAME|VIDEO)$/.test(live.tagName)) report.pairMismatches.push(live.tagName + "->" + copy.tagName);
      const tag = live.tagName;
      if (tag === "INPUT" && (live.type === "checkbox" || live.type === "radio")) {
        live.checked ? copy.setAttribute("checked", "") : copy.removeAttribute("checked");
        report.formFixed++;
      } else if (tag === "SELECT") {
        [...live.options].forEach((o, i) => {
          const c = copy.options ? copy.options[i] : null;
          if (c) (o.selected ? c.setAttribute("selected", "") : c.removeAttribute("selected"));
        });
        report.formFixed++;
      } else if (tag === "TEXTAREA") {
        copy.textContent = live.value;
        report.formFixed++;
      } else if (tag === "IFRAME") {
        lateRepairs.push(() => {
          const cs = css(live);
          const own = framePictures.get(live);
          const box = doc.createElement(own ? "img" : "div");
          for (const p of ["display", "vertical-align", "margin", "border", "border-radius", "box-shadow", "float", "position", "inset", "z-index", "transform", "opacity"])
            box.style.setProperty(p, cs.getPropertyValue(p));
          box.style.boxSizing = "border-box";
          box.style.width = live.offsetWidth + "px";
          box.style.height = live.offsetHeight + "px";
          if (own) {
            box.src = own;
            box.style.padding = cs.padding;
          } else {
            box.style.display = "flex"; box.style.alignItems = "center"; box.style.justifyContent = "center";
            box.style.background = "repeating-linear-gradient(45deg, #eef0f4 0 10px, #e2e6ec 10px 20px)";
            box.style.color = "#4a5568"; box.style.font = "12px system-ui, sans-serif"; box.style.textAlign = "center";
            box.textContent = "Page from another site (browsers do not allow copying it)";
            report.otherSiteFrames++;
          }
          copy.replaceWith(box);
        });
      }
      if (keepLines && copy.nodeType === 1 && onOneLine(live)) {
        copy.style.whiteSpace = "nowrap";
        report.keptOnOneLine++;
      }
      if (keepColumns && tag === "TABLE" && copy.nodeType === 1) keepTableColumns(live, copy);
      if (live === doc.body && pageScrolled) prependTranslate(copy, -win.scrollX, -win.scrollY);
      if (scrolled(live)) {
        const cs = css(live);
        const wrap = doc.createElement("div");
        while (copy.firstChild) wrap.append(copy.firstChild);
        for (const p of ["display", "flex-direction", "flex-wrap", "align-items", "align-content", "justify-content", "justify-items",
          "row-gap", "column-gap", "grid-template-columns", "grid-template-rows", "grid-template-areas", "grid-auto-flow", "grid-auto-rows", "grid-auto-columns"])
          wrap.style.setProperty(p, cs.getPropertyValue(p));
        if (wrap.style.display.startsWith("inline-")) wrap.style.display = wrap.style.display.slice(7);
        if (!/flex|grid/.test(cs.display)) wrap.style.display = "block";
        copy.style.display = cs.display.startsWith("inline") ? "inline-block" : "block";
        wrap.style.minHeight = (live.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)) + "px";
        wrap.style.transform = `translate(${-live.scrollLeft}px, ${-live.scrollTop}px)`;
        copy.append(wrap);
        report.scrollAreas++;
      }
      const m = placeAt.get(live);
      if (m) {
        copy.style.left = m.left + "px"; copy.style.top = m.top + "px";
        copy.style.right = "auto"; copy.style.bottom = "auto";
        copy.style.width = m.width; copy.style.height = m.height;
        report.moved++;
      }
      const s = stickyShift.get(live);
      if (s) {
        copy.style.position = "relative";
        for (const side of ["top", "right", "bottom", "left"]) copy.style[side] = "auto";
        if (s.x || s.y) prependTranslate(copy, s.x, s.y);
        report.stickyMoved++;
      }
      if (topLayer.includes(live)) {
        lateRepairs.push(() => {
          const backdrop = css(live, "::backdrop");
          const b = doc.createElement("div");
          b.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px;z-index:2147483646;` +
            `background:${backdrop.background};opacity:${backdrop.opacity};backdrop-filter:${backdrop.backdropFilter}`;
          copyRoot.append(b);
          copy.style.zIndex = "2147483647";
          copyRoot.append(copy);
          report.topLayer++;
        });
      }
    };

    const realProperties = [...css(root)].filter((name) => !name.startsWith("--"));
    const clear = "rgba(0, 0, 0, 0)";
    const rootBg = css(root).backgroundColor, bodyBg = doc.body ? css(doc.body).backgroundColor : clear;
    const options = {
      debug: !!debug && debug !== true,
      scale: dpr,
      width: W,
      height: H,
      backgroundColor: rootBg !== clear ? rootBg : bodyBg !== clear ? bodyBg : "#ffffff",
      fetch: { placeholderImage: placeholder },
      ...(skipVariables ? { includeStyleProperties: realProperties } : {}),
      filter: (node) => {
        const parent = node.parentNode && node.parentNode.nodeType === 11 ? node.parentNode.host : node.parentNode;
        if (parent && emptied.has(parent)) return false;
        if (node.nodeType === 1 && (node.id || "").startsWith("__SANDBOX__")) return false;
        if (node.nodeType === 1 && node.hasAttribute("data-pinpoint-ui")) return false;
        if (node.nodeType !== 3) stack.push(node);
        return true;
      },
      onCloneEachNode: (copy) => {
        if (paired.has(copy)) return;
        paired.add(copy);
        repair(stack.length ? stack.pop() : root, copy);
      },
      onCloneNode: (copy) => {
        copyRoot = copy;
        for (const r of lateRepairs) r();
      },
    };
    if (inspect && doc === document) {
      const svg = await ms.domToForeignObjectSvg(root, options);
      const frame = doc.createElement("iframe");
      frame.setAttribute("data-pinpoint-ui", "");
      frame.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px;border:0;opacity:0;pointer-events:none;z-index:-1`;
      doc.body.append(frame);
      const fd = frame.contentDocument;
      fd.body.style.margin = "0";
      fd.body.append(fd.importNode(svg, true));
      await fd.fonts.ready;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const boxes = (d) => [...d.querySelectorAll(inspect)].map((el) => { const r = el.getBoundingClientRect(); return [+r.left.toFixed(2), +r.top.toFixed(2), +r.width.toFixed(2), +r.height.toFixed(2)]; });
      inspected = { live: boxes(doc), copy: boxes(fd) };
      frame.remove();
      return null;
    }
    const canvas = await ms.domToCanvas(root, options);
    report.leftOnStack += stack.length;
    return canvas;
  }

  let inspected = null;
  const canvas = await copyScreen(document);
  if (inspect) return { inspected, report };
  const captureMs = performance.now() - t0;
  const W = innerWidth, H = innerHeight;

  const rects = {};
  for (const sel of targets) {
    const el = document.querySelector(sel);
    if (!el) { rects[sel] = null; continue; }
    const r = el.getBoundingClientRect();
    const x = Math.max(0, r.left), y = Math.max(0, r.top);
    const w = Math.min(W, r.right) - x, h = Math.min(H, r.bottom) - y;
    rects[sel] = w > 0 && h > 0 ? { x, y, w, h } : null;
  }
  const blobOf = (c, type, quality) => new Promise((res) => c.toBlob(res, type, quality));
  const dataUrl = (blob) => new Promise((res) => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(blob); });
  const t1 = performance.now();
  const k = Math.min(1, maxWidth / canvas.width);
  const screen = document.createElement("canvas");
  screen.width = Math.round(canvas.width * k); screen.height = Math.round(canvas.height * k);
  const sc = screen.getContext("2d");
  sc.drawImage(canvas, 0, 0, screen.width, screen.height);
  const o = outline && rects[outline];
  if (o) { sc.strokeStyle = "#e4572e"; sc.lineWidth = 3; sc.strokeRect((o.x - 4) * dpr * k, (o.y - 4) * dpr * k, (o.w + 8) * dpr * k, (o.h + 8) * dpr * k); }
  const screenWebp = await blobOf(screen, "image/webp", 0.8);
  const closeUps = {};
  for (const sel of targets) {
    const r = rects[sel];
    if (!r) continue;
    const x = Math.max(0, r.x - padding), y = Math.max(0, r.y - padding);
    const w = Math.min(W, r.x + r.w + padding) - x, h = Math.min(H, r.y + r.h + padding) - y;
    const kk = Math.min(1, maxWidth / (w * dpr));
    const c = document.createElement("canvas");
    c.width = Math.round(w * dpr * kk); c.height = Math.round(h * dpr * kk);
    c.getContext("2d").drawImage(canvas, x * dpr, y * dpr, w * dpr, h * dpr, 0, 0, c.width, c.height);
    const b = await blobOf(c, "image/webp", 0.8);
    closeUps[sel] = { bytes: b.size, data: await dataUrl(b) };
  }
  const encodeMs = performance.now() - t1;
  const png = await blobOf(canvas, "image/png");
  return {
    readMs: report.readMs, captureMs, encodeMs, dpr, rects, closeUps,
    report: debug ? report : { ...report, pairMismatches: report.pairMismatches.length },
    screen: { bytes: screenWebp.size, width: screen.width, height: screen.height, data: await dataUrl(screenWebp) },
    picture: await dataUrl(png),
  };
}
