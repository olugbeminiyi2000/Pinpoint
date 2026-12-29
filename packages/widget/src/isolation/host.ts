// Where the widget lives on the page (design.md 6.1, proven in the style-isolation spike, D-034):
//
// - A Shadow DOM, so the app's styles cannot reach in and the widget's cannot leak out.
// - A child of <html>, not <body>: zoom, transforms and filters on the app's body do not reach it,
//   and dialog libraries that switch off everything in <body> do not switch it off.
// - A manual popover in the browser's top layer, raised again whenever the app opens or closes a
//   dialog or popover, so it stays above them whatever their z-index.
// - Inside the browser's own modal dialog or popover while one is open: the browser makes
//   everything outside a modal dialog unclickable, and closes a popover on a click outside it.
// - `inert` or `aria-hidden` put on it by a dialog library is removed at once.
import { WIDGET_CSS } from "./styles";

export type WidgetHost = {
  host: HTMLElement;
  root: ShadowRoot;
  mount: HTMLElement; // where Preact draws
  ours: (node: EventTarget | null) => boolean;
  destroy: () => void;
};

export function makeHost(doc: Document): WidgetHost {
  const host = doc.createElement("pinpoint-widget");
  host.setAttribute("data-pinpoint-ui", "");
  host.setAttribute("popover", "manual");
  const root = host.attachShadow({ mode: "open" });
  const style = doc.createElement("style");
  style.textContent = WIDGET_CSS;
  const mount = doc.createElement("div");
  mount.className = "pp";
  root.append(style, mount);

  const ours = (node: EventTarget | null): boolean => {
    if (!node) return false;
    if (node === host) return true;
    return node instanceof Node && (node.getRootNode() === root || host.contains(node));
  };

  const focusedInside = () => root.activeElement as HTMLElement | null;
  const show = () => {
    try {
      if (host.isConnected && !host.matches(":popover-open")) host.showPopover();
    } catch {
      // A browser without popovers still shows it, by z-index.
    }
  };
  // Showing a popover again puts it on top of the top layer. Focus inside is kept.
  const raise = () => {
    if (!host.isConnected) return;
    const focused = focusedInside();
    try {
      if (host.matches(":popover-open")) host.hidePopover();
      host.showPopover();
    } catch {
      // as above
    }
    focused?.focus({ preventScroll: true });
  };
  const topModal = () => [...doc.querySelectorAll("dialog")].filter((d) => d.matches(":modal")).pop() ?? null;
  const topPopover = () =>
    [...doc.querySelectorAll("[popover]")]
      .filter((p) => p !== host && p.getAttribute("popover") !== "manual" && p.matches(":popover-open"))
      .pop() ?? null;
  const place = () => {
    const parent = topPopover() ?? topModal() ?? doc.documentElement;
    if (host.parentNode === parent) return;
    const focused = focusedInside();
    parent.append(host);
    show();
    focused?.focus({ preventScroll: true });
  };
  const topLayerChanged = () => {
    place();
    raise();
  };

  // The app opened or closed a dialog or popover: take the top again, inside a modal if needed.
  // Ordinary page updates cost one cheap check.
  const onToggle = (event: Event) => {
    if (!ours(event.target)) queueMicrotask(topLayerChanged);
  };
  doc.addEventListener("toggle", onToggle, true);
  const pageWatch = new MutationObserver((records) => {
    if (records.some((r) => r.type === "attributes" && (r.target as Element).tagName === "DIALOG")) queueMicrotask(topLayerChanged);
    else if (!host.isConnected) place(); // the dialog it sat in was removed from the page
  });
  pageWatch.observe(doc, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
  const guard = new MutationObserver(() => {
    for (const name of ["inert", "aria-hidden"]) if (host.hasAttribute(name)) host.removeAttribute(name);
  });
  guard.observe(host, { attributes: true, attributeFilter: ["inert", "aria-hidden"] });

  place();
  return {
    host,
    root,
    mount,
    ours,
    destroy: () => {
      doc.removeEventListener("toggle", onToggle, true);
      pageWatch.disconnect();
      guard.disconnect();
      host.remove();
    },
  };
}
