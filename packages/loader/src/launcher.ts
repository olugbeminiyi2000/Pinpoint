// The loader's small button in the corner, shown only when the widget cannot be fetched (design.md
// 5.3, D-059), and fetching the widget.
//
// It sits in a Shadow DOM, under <html>, as a manual popover in the browser's top layer, so the
// app's styles cannot reach it and the app's own pop-ups cannot cover it (design.md 6.1, D-034).
// The widget repeats these protections in full; the button only needs the basics. `all: initial
// !important` resets every property of the host, the app's own rules for every element included,
// so only the placing needs saying again.

export const WIDGET_TIMEOUT_MS = 5000;

export type Launcher = { host: HTMLElement; button: HTMLButtonElement; hide(): void; show(): void };

// Only ever shown with words on it ("Pinpoint can't connect right now. Try again", "Opening…"), which
// are also its name for screen readers. The style is kept short: the loader stays under 3 KB
// compressed (design.md 5.1).
const STYLE = `:host{all:initial!important;position:fixed!important;right:16px!important;bottom:16px!important;z-index:2147483647!important}button{height:44px;font-weight:600;color:#fff;background:#2f5bd3;border:0;border-radius:22px;padding:0 15px;cursor:pointer}[data-failed]{background:#b42318}`;

export function makeLauncher(doc: Document, onOpen: () => void): Launcher {
  const host = doc.createElement("pinpoint-launcher");
  host.setAttribute("data-pinpoint-ui", "");
  host.setAttribute("popover", "manual");
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>${STYLE}</style><button></button>`;
  const button = root.querySelector("button")!;
  button.addEventListener("click", onOpen);
  const show = () => {
    if (!host.isConnected) doc.documentElement.append(host);
    try {
      if (!host.matches(":popover-open")) host.showPopover();
    } catch {
      // A browser without popovers still shows it, by z-index.
    }
  };
  show();
  return {
    host,
    button,
    show,
    // Taken off the page: its reset (all: initial !important) would outweigh the hidden attribute.
    hide: () => host.remove(),
  };
}

// Adds the widget's script to the page. Resolves when it has run, rejects if it cannot be
// fetched within the time limit; the page is never held up either way (rule 1).
export function loadWidget(doc: Document, server: string, timeoutMs = WIDGET_TIMEOUT_MS): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = doc.createElement("script");
    script.src = `${server}/widget/widget.js`;
    script.async = true;
    script.setAttribute("data-pinpoint-ui", "");
    const timer = setTimeout(() => {
      script.remove();
      reject();
    }, timeoutMs);
    script.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    script.onerror = () => {
      clearTimeout(timer);
      script.remove();
      reject();
    };
    doc.head.append(script);
  });
}
