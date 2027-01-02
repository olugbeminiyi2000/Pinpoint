(() => {
  const o = Object.assign(
    { shadow: true, reset: true, ownVars: true, topLayer: true, popoverType: "manual", underHtml: true, shield: true, inertGuard: true, intoModal: true, intoPopover: true, fonts: true, fontBase: "" },
    window.__ppOptions || {},
  );
  const state = { picked: null, fontLoaded: { inter: false, mono: false }, fontError: "", moves: 0, raises: 0, guarded: 0 };
  window.__ppState = state;

  const INTER = "Pinpoint Inter", MONO = "Pinpoint Mono";
  if (o.fonts && o.fontBase) {
    for (const [family, file, key] of [[INTER, "inter.woff2", "inter"], [MONO, "mono.woff2", "mono"]]) {
      const face = new FontFace(family, `url(${o.fontBase}/${file})`, { weight: "100 900", display: "swap" });
      document.fonts.add(face);
      face.load().then(() => { state.fontLoaded[key] = true; }, (e) => { state.fontError += `${family}: ${e && e.message}; `; });
    }
  }

  const css = `
    ${o.reset ? ":host { all: initial !important; }" : ""}
    :host { position: fixed !important; inset: auto 16px 16px auto !important; z-index: 2147483647 !important;
            display: block !important; margin: 0 !important; padding: 0 !important; border: 0 !important;
            background: transparent !important; overflow: visible !important; width: auto !important; height: auto !important; }
    ${o.ownVars ? `.root { --accent: #2f5bd3; --panel: #ffffff; --ink: #1d2433; --soft: #5b6475; --line: #d6dbe4; --radius: 10px; }` : ""}
    .root { font: 14px/1.45 "${INTER}", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
            font-feature-settings: "cv05", "zero"; color: var(--ink, #1d2433); color-scheme: light;
            display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
    .code { font-family: "${MONO}", ui-monospace, "Cascadia Mono", Consolas, monospace; font-size: 12px; }
    .bar { display: flex; gap: 6px; padding: 6px; background: var(--panel, #fff); border: 1px solid var(--line, #d6dbe4);
           border-radius: var(--radius, 10px); box-shadow: 0 4px 16px rgba(0,0,0,.14); }
    button { font: inherit; font-weight: 600; color: #fff; background: var(--accent, #2f5bd3); border: 0;
             border-radius: 7px; padding: 6px 12px; cursor: pointer; }
    button.ghost { color: var(--ink, #1d2433); background: transparent; border: 1px solid var(--line, #d6dbe4); }
    .panel { width: 300px; padding: 12px; background: var(--panel, #fff); border: 1px solid var(--line, #d6dbe4);
             border-radius: var(--radius, 10px); box-shadow: 0 8px 28px rgba(0,0,0,.18); display: none; }
    .panel.open { display: block; }
    .panel h3 { margin: 0 0 4px; font-size: 14px; font-weight: 600; }
    .panel p { margin: 0 0 8px; color: var(--soft, #5b6475); }
    textarea { box-sizing: border-box; width: 100%; height: 72px; font: inherit; color: var(--ink, #1d2433);
               background: #fff; border: 1px solid var(--line, #d6dbe4); border-radius: 7px; padding: 6px 8px; resize: none; }
    .outline { position: fixed; pointer-events: none; border: 2px solid var(--accent, #2f5bd3); border-radius: 3px;
               background: rgba(47, 91, 211, .08); display: none; box-sizing: border-box; }
  `;

  function build() {
    const host = document.createElement("pinpoint-widget");
    host.setAttribute("data-pinpoint-ui", "");
    if (o.topLayer) host.setAttribute("popover", o.popoverType);
    const root = o.shadow ? host.attachShadow({ mode: "open" }) : host;
    root.innerHTML = `<style>${o.shadow ? css : css.replace(/:host/g, "pinpoint-widget")}</style>
      <div class="outline" part="outline"></div>
      <div class="root">
        <div class="panel" data-pp="panel">
          <h3>Comment</h3>
          <p>On <span class="code" data-pp="where">nothing picked yet</span></p>
          <textarea data-pp="text" placeholder="What should change?"></textarea>
        </div>
        <div class="bar">
          <button data-pp="comment">Comment</button>
          <button class="ghost" data-pp="pick">Pick</button>
        </div>
      </div>`;
    return { host, root };
  }

  const { host, root } = build();
  const $ = (name) => root.querySelector(`[data-pp="${name}"]`);
  const outline = root.querySelector(".outline");
  const ours = (node) => !!node && (node === host || (o.shadow ? node.getRootNode && node.getRootNode() === root : host.contains(node)));
  const activeInside = () => (o.shadow ? root.activeElement : host.contains(document.activeElement) ? document.activeElement : null);
  window.__ppHost = host;

  const home = () => (o.underHtml ? document.documentElement : document.body);
  const show = () => { if (o.topLayer && host.isConnected && !host.matches(":popover-open")) try { host.showPopover(); } catch {} };
  const raise = () => {
    if (!o.topLayer || !host.isConnected) return;
    const focused = activeInside();
    try { if (host.matches(":popover-open")) host.hidePopover(); host.showPopover(); state.raises++; } catch {}
    if (focused) focused.focus();
  };
  const topModal = () => [...document.querySelectorAll("dialog")].filter((d) => d.matches(":modal")).pop() || null;
  const topPopover = () => [...document.querySelectorAll("[popover]")].filter((p) => p !== host && p.matches(":popover-open") && p.getAttribute("popover") !== "manual").pop() || null;
  const place = () => {
    const parent = (o.intoPopover && topPopover()) || (o.intoModal && topModal()) || home();
    if (!parent) return;
    if (host.parentNode !== parent) {
      const focused = activeInside();
      parent.append(host);
      state.moves++;
      show();
      if (focused) focused.focus();
    }
  };
  const topLayerChanged = () => { place(); raise(); };
  const start = () => { place(); };
  if (document.documentElement && (o.underHtml || document.body)) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });

  document.addEventListener("toggle", (e) => { if (!ours(e.target)) queueMicrotask(topLayerChanged); }, true);
  new MutationObserver((records) => {
    if (records.some((r) => r.type === "attributes" && r.target.tagName === "DIALOG")) queueMicrotask(topLayerChanged);
    else if (!host.isConnected) place();
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });

  if (o.inertGuard) {
    new MutationObserver(() => {
      for (const a of ["inert", "aria-hidden"]) if (host.hasAttribute(a)) { host.removeAttribute(a); state.guarded++; }
    }).observe(host, { attributes: true, attributeFilter: ["inert", "aria-hidden"] });
  }

  const handlers = [];
  const on = (type, name, fn) => {
    if (o.shield) handlers.push({ type, name, fn });
    else (name ? $(name) : root).addEventListener(type, fn);
  };
  if (o.shield) {
    const fromUs = (e) => ours(e.composedPath()[0]) || ours(e.target) || (e.relatedTarget && ours(e.relatedTarget));
    for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "contextmenu", "touchstart", "touchend",
      "focusin", "focusout", "focus", "blur", "keydown", "keyup", "keypress", "beforeinput", "input", "wheel"])
      window.addEventListener(type, (e) => {
        if (!fromUs(e)) return;
        e.stopImmediatePropagation();
        const path = e.composedPath();
        for (const h of handlers) if (h.type === type && (!h.name || path.includes($(h.name)))) h.fn(e);
      }, true);
  }
  on("keydown", null, (e) => {
    if (e.key === "Escape") { e.preventDefault(); $("panel").classList.remove("open"); }
  });

  on("click", "comment", () => {
    $("panel").classList.toggle("open");
    if ($("panel").classList.contains("open")) $("text").focus();
  });
  let picking = false;
  const stopPicking = () => { picking = false; outline.style.display = "none"; };
  on("click", "pick", () => { picking = true; });
  const under = (x, y) => {
    host.style.pointerEvents = "none";
    const el = document.elementFromPoint(x, y);
    host.style.pointerEvents = "";
    return el;
  };
  window.addEventListener("pointermove", (e) => {
    if (!picking || ours(e.composedPath()[0])) return;
    const el = under(e.clientX, e.clientY);
    if (!el || ours(el)) return;
    const r = el.getBoundingClientRect();
    Object.assign(outline.style, { display: "block", left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
  }, true);
  for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
    window.addEventListener(type, (e) => {
      if (!picking || ours(e.composedPath()[0])) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (type !== "click") return;
      const el = under(e.clientX, e.clientY);
      state.picked = el ? (el.id || el.getAttribute("data-testid") || el.tagName.toLowerCase()) : null;
      $("where").textContent = state.picked || "nothing";
      stopPicking();
      $("panel").classList.add("open");
      $("text").focus();
    }, true);
  }
})();
