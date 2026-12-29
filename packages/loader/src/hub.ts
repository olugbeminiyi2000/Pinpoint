// window.__pinpoint: how the host app, the loader and the widget reach each other on the page
// (design.md 5.4). It exists only while Pinpoint is awake, so `window.__pinpoint?.setContext(...)`
// in the app does nothing for everyone else.
import type { AppContext, BuildInfo, ErrorRecord, RequestRecord, StepRecord } from "@pinpointjs/shared";

export const HUB_VERSION = 1;

export type PinpointHub = {
  version: typeof HUB_VERSION;
  project: string;
  server: string; // the Pinpoint server's address, without a trailing slash
  build: BuildInfo | null; // null: the app was not built through pinpoint-build, so it has no ids
  requests(): RequestRecord[];
  errors(): ErrorRecord[];
  steps(): StepRecord[];
  // The host app's own state, saved with each comment: short plain values only.
  context(): AppContext;
  setContext(values: AppContext): void;
  // The loader's own small button, shown only when the widget cannot be fetched; the widget hides
  // it when it takes over (D-059).
  launcher: { hide(): void; show(): void };
  // Set by the widget: whether a node belongs to Pinpoint's own screen, so its clicks are not steps.
  isOurs: (node: EventTarget | null) => boolean;
  // Set by the widget: sees every press, key, focus and input event first, at the window, before
  // any listener of the app (the loader starts first, so its listeners are first). Returning
  // true stops the event there, so the app never sees it (the event shield, design.md 6.1).
  intercept: ((event: Event) => boolean) | null;
  // Set by the loader: the reviewer asked to pick (a click on its button, or Alt+C) before the
  // widget arrived, so the widget opens with picking on (D-059).
  asked: boolean;
};

// The events the shield sees first (design.md 6.1, D-032).
export const SHIELDED_EVENTS = "pointerdown pointerup mousedown mouseup click dblclick contextmenu touchstart touchend focusin focusout focus blur keydown keyup keypress beforeinput input wheel".split(" ");

declare global {
  interface Window {
    __pinpoint?: PinpointHub;
  }
}
