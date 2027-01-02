import { h, render } from "preact";
import { addFonts } from "./isolation/fonts";
import { makeHost } from "./isolation/host";
import { apiClient } from "./send/api-client";
import { makeOutbox } from "./send/outbox";
import { readSignIn } from "./send/sign-in";
import { App } from "./ui/app";

declare global {
  interface Window {
    __pinpointWidget?: { destroy(): void };
  }
}

export function mountWidget(win: Window & typeof globalThis): boolean {
  const hub = win.__pinpoint;
  if (!hub || win.__pinpointWidget) return false;
  const host = makeHost(win.document);
  addFonts(win.document, hub.server);
  const ours = (node: EventTarget | null) => host.ours(node) || (node instanceof win.Element && !!node.closest("[data-pinpoint-ui]"));
  hub.isOurs = ours;
  hub.launcher.hide();
  const api = apiClient(hub.server, hub.project, () => readSignIn(win, hub.project)?.token ?? null);
  const turnOff = () => {
    const url = new URL(win.location.href);
    url.searchParams.set("pp", "0");
    win.location.assign(url.toString());
  };
  render(h(App, { hub, win, api, outbox: makeOutbox(api), ours, onTurnOff: turnOff, box: host.mount }), host.mount);
  win.__pinpointWidget = {
    destroy: () => {
      render(null, host.mount);
      host.destroy();
      hub.launcher.show();
      delete win.__pinpointWidget;
    },
  };
  return true;
}
