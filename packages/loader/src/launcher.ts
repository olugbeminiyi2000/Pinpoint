export const WIDGET_TIMEOUT_MS = 5000;

export type Launcher = { host: HTMLElement; button: HTMLButtonElement; hide(): void; show(): void };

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
    }
  };
  show();
  return {
    host,
    button,
    show,
    hide: () => host.remove(),
  };
}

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
