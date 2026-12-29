// Style-isolation spike: a test widget, the size of the real one's risky parts.
// It is run before the app's own scripts (like the loader will be), with window.__ppOptions set.
//
// Each protection can be switched off, so every check can be shown failing:
//   reset       The widget's root resets every inherited style (`all: initial`), so the app's
//               text settings (font, colour, letter spacing, colour scheme...) stop at its edge.
//   ownVars     The widget defines every style variable it uses on its own root, so the app's
//               variables of the same name (`--accent`) never reach it.
//   topLayer    The widget's host is a popover in the browser's top layer, raised again whenever
//               the app opens a dialog or popover, so it stays above them whatever their z-index.
//   underHtml   The host is a child of <html>, not <body>: zoom, transform and filters set on the
//               app's body do not reach it.
//   shield      Events that start inside the widget are stopped at the window before the app
//               sees them, so the app's "click outside closes", focus traps and Esc keys never act
//               on the reviewer's clicks and typing in the widget.
//   inertGuard  If the app switches off everything outside its dialog (inert, aria-hidden), the
//               widget's host is switched back on.
//   intoModal   While the browser's own modal dialog is open, everything outside it is inert by
//               browser rule, so the host moves inside the open dialog, and back when it closes.
//   intoPopover A click outside the browser's own popover closes it, by browser rule, before any
//               script sees the click. While one is open the host moves inside it, so a click on
//               the widget counts as a click inside the popover.
//   shadow      The widget lives in a Shadow DOM. Off: its markup and styles sit in the page itself,
//               to show what leaks out without the seal.
//   popoverType How the host joins the top layer: "manual" (stays until removed) or "hint".
//   fonts       Inter and JetBrains Mono are registered under names only Pinpoint uses, through
//               the FontFace API (no style is added to the app's page). System fonts if they fail.
(() => {
  const o = Object.assign(
    { shadow: true, reset: true, ownVars: true, topLayer: true, popoverType: "manual", underHtml: true, shield: true, inertGuard: true, intoModal: true, intoPopover: true, fonts: true, fontBase: "" },
    window.__ppOptions || {},
  );
  const state = { picked: null, fontLoaded: { inter: false, mono: false }, fontError: "", moves: 0, raises: 0, guarded: 0 };
  window.__ppState = state;

  // ---------- Fonts ----------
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

  // ---------- Where the host lives ----------
  const home = () => (o.underHtml ? document.documentElement : document.body);
  const show = () => { if (o.topLayer && host.isConnected && !host.matches(":popover-open")) try { host.showPopover(); } catch {} };
  // Showing a popover again puts it at the top of the top layer. Focus inside is kept.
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

  // The app opened or closed a dialog or popover: take the top again, inside a modal if needed.
  // Only top-layer changes raise it; ordinary page updates cost one cheap check.
  document.addEventListener("toggle", (e) => { if (!ours(e.target)) queueMicrotask(topLayerChanged); }, true);
  new MutationObserver((records) => {
    if (records.some((r) => r.type === "attributes" && r.target.tagName === "DIALOG")) queueMicrotask(topLayerChanged);
    else if (!host.isConnected) place(); // the dialog it sat in was removed from the page
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });

  // ---------- Inert guard ----------
  if (o.inertGuard) {
    new MutationObserver(() => {
      for (const a of ["inert", "aria-hidden"]) if (host.hasAttribute(a)) { host.removeAttribute(a); state.guarded++; }
    }).observe(host, { attributes: true, attributeFilter: ["inert", "aria-hidden"] });
  }

  // ---------- The shield ----------
  // Runs first (window, capture phase). Events from inside the widget, and focus moving into it,
  // never reach the app's listeners; the widget's own listeners still run, inside its shadow root.
  // Stopping an event at the window stops it everywhere, the widget's own listeners included, so
  // with the shield on the widget's handlers are run by the shield itself. What the browser does by
  // itself (focusing on a click, typing into a box) is not a listener and still happens.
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
  // Esc inside the widget closes the widget's box, never the app's dialog (a browser dialog closes
  // on Esc by default, without any listener, so its default is prevented here).
  on("keydown", null, (e) => {
    if (e.key === "Escape") { e.preventDefault(); $("panel").classList.remove("open"); }
  });

  // ---------- Commenting and picking ----------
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
  // While picking, presses on the app are caught: picking a button must not press it.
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
