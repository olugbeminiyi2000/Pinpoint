// The loader (design.md 5): started once, as early as the app allows (in Next, from
// instrumentation-client.ts, before the app's own code runs). For a normal user it checks two
// things and stops: no requests, no timers, nothing patched (rule 2). It never throws into the
// app (rule 1).
import type { AppContext, BuildInfo, ErrorRecord, RequestRecord, StepRecord } from "@pinpointjs/shared";
import { MAX_CONTEXT_KEYS, MAX_ERRORS, MAX_REQUESTS, MAX_STEPS } from "@pinpointjs/shared/limits";
import { HUB_VERSION, SHIELDED_EVENTS, type PinpointHub } from "./hub";
import { keepWebGLDrawings } from "./keep-webgl";
import { loadWidget, makeLauncher } from "./launcher";
import { recordErrors } from "./record-errors";
import { recordRequests } from "./record-requests";
import { recordSteps } from "./record-steps";
import { ringBuffer } from "./ring-buffer";
import { shouldWake } from "./wake";

export type LoaderOptions = {
  project: string;
  server: string; // the Pinpoint server, such as http://localhost:3475
  // process.env.PINPOINT_BUILD_INFO, which withPinpoint writes into a review build. Undefined in
  // an ordinary build: Pinpoint still opens, but the widget says the page has no ids.
  build?: string | undefined;
};

function readBuild(text: string | undefined): BuildInfo | null {
  if (!text) return null;
  try {
    const info = JSON.parse(text) as BuildInfo;
    return info && (info.mode === "build" || info.mode === "dev") ? info : null;
  } catch {
    return null;
  }
}

// Returns whether Pinpoint woke up.
export function startPinpoint(options: LoaderOptions): boolean {
  try {
    if (typeof window === "undefined" || window.__pinpoint) return false;
    let storage: Storage | null = null;
    try {
      storage = window.localStorage;
    } catch {
      storage = null;
    }
    if (!shouldWake(window.location.search, storage, options.project)) return false;
    wake(window, options);
    return true;
  } catch {
    return false;
  }
}

function wake(win: Window & typeof globalThis, options: LoaderOptions): void {
  const server = options.server.replace(/\/+$/, "");
  const requests = ringBuffer<RequestRecord>(MAX_REQUESTS);
  const errors = ringBuffer<ErrorRecord>(MAX_ERRORS);
  const steps = ringBuffer<StepRecord>(MAX_STEPS);
  let context: AppContext = {};

  keepWebGLDrawings(win);
  // Registered before anything else, so the widget's shield is the first listener of all.
  for (const type of SHIELDED_EVENTS) {
    win.addEventListener(type, (event) => {
      try {
        if (hub.intercept) {
          if (hub.intercept(event)) event.stopImmediatePropagation();
        } else if (event.type === "keydown" && (event as KeyboardEvent).altKey && (event as KeyboardEvent).code === "KeyC") {
          // Alt+C before the widget has arrived: kept from the app, and the widget opens picking
          // when it comes (D-049, D-059).
          event.preventDefault();
          event.stopImmediatePropagation();
          ask();
        }
      } catch {
        // A broken widget never breaks the app's own events.
      }
    }, true);
  }
  const stepRecorder = recordSteps(win, steps, (node) => hub.isOurs(node));
  // Pinpoint's own calls to its server are not the app's requests.
  recordRequests(win, requests, (url) => url.startsWith(server), stepRecorder.onRequest);
  recordErrors(win, errors);

  let loading = false;
  let button: HTMLButtonElement | null = null;
  // The loader's own button, made only when the widget cannot be fetched (D-059).
  const launcher = {
    hide: () => {},
    show: () => {
      const made = makeLauncher(win.document, ask);
      launcher.hide = made.hide;
      launcher.show = made.show;
      button = made.button;
    },
  };
  const hub: PinpointHub = {
    version: HUB_VERSION,
    project: options.project,
    server,
    build: readBuild(options.build),
    requests: () => requests.list(),
    errors: () => errors.list(),
    steps: () => steps.list(),
    context: () => ({ ...context }),
    setContext: (values) => {
      try {
        const next: AppContext = { ...context };
        for (const [key, value] of Object.entries(values ?? {})) {
          if (!(key in next) && Object.keys(next).length >= MAX_CONTEXT_KEYS) break;
          next[key.slice(0, 40)] = typeof value === "string" ? value.slice(0, 200) : value;
        }
        context = next;
      } catch {
        // never in the app's way
      }
    },
    launcher,
    // Until the widget sets its own: anything marked as Pinpoint's (the launcher button).
    isOurs: (node) => node instanceof win.Element && !!node.closest("[data-pinpoint-ui]"),
    intercept: null,
    asked: false,
  };
  win.__pinpoint = hub;

  const open = () => {
    if (loading) return;
    loading = true;
    if (button) {
      button.textContent = "Opening…";
      button.removeAttribute("data-failed");
    }
    loadWidget(win.document, server).then(
      () => {
        loading = false;
      },
      () => {
        loading = false;
        // Said plainly on the loader's own button; a click tries again.
        launcher.show();
        button!.textContent = "Pinpoint can't connect right now. Try again";
        button!.setAttribute("data-failed", "");
      },
    );
  };
  // The reviewer asked to pick, by a click on the loader's button or Alt+C.
  const ask = () => {
    hub.asked = true;
    open();
  };
  // The widget is fetched once the page has its body; the recording above has already begun.
  if (win.document.readyState === "loading") win.document.addEventListener("DOMContentLoaded", open, { once: true });
  else open();
}
