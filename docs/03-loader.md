# Layer 3: the loader

The [standalone installer](standalone.md) reads the project key from `data-site`, its environment from `data-environment` and its server from its own script address. It uses the same loader as the optional Next.js integration. The widget build creates `/widget/install.js` alongside `/widget/widget.js`. See [L-081](../learning-log.md#l-081-a-script-that-knows-which-site-it-belongs-to).

Last updated: 18 Dec 2026, M1 step 6. Design: [design.md](../design.md) section 5; decisions D-045, D-047 and D-049.

## 1. What it does

The loader is a small script that is part of your app. For almost everyone it checks two things when a page opens and then does nothing at all. For a reviewer who has turned Pinpoint on, it starts recording what the app does (its requests, errors and clicks), shows a small round Pinpoint button in the corner, and fetches the widget (layer 4) when that button is clicked or `Alt+C` is pressed.

## 2. Why it exists

A comment is far more useful with what led up to it: which requests drew the screen, which errors happened, which clicks brought the reviewer there. That can only be recorded from the moment the page opens, before anyone thinks of commenting. But the widget is large, and most people using the app are not reviewers. So a tiny loader is always there, and the widget is fetched only when wanted.

## 3. Where it sits

- The loader reads the page address, tab and browser activation flags and optional build information.
- **Out:** `window.__pinpoint`, the meeting point the widget and your app use: the recent requests, errors and steps, your app's own context, the build information, and the button.

## 4. How it works, step by step

**Step 1: start before the app.** Your app starts the loader from the earliest place it has. In Next that is `instrumentation-client.ts`, which Next runs before the app's own code:

```ts
import { startPinpoint } from "@pinpointjs/loader";

startPinpoint({
  project: "sample",
  server: process.env.NEXT_PUBLIC_PINPOINT_SERVER ?? "http://localhost:3475",
  build: process.env.PINPOINT_BUILD_INFO,
});
```

**Step 2. Check for a review.** Start Review sets `pp=review` and places a single-use code in the URL fragment. The standalone installer removes both as soon as it runs. The widget exchanges the code and stores an expiry time for that tab and project. A normal visit without an active review stops here. Manual links still accept `?pp=1` to enable the widget across visits and `?pp=0` to forget activation.

**Step 3: the shield's listeners first.** Before anything else it adds one listener per kind of press, key, focus and input event on the window. Because the loader runs before the app, these are the first listeners of all; when the widget is open, they hand it every event first (layer 4, "The app never hears the widget").

**Step 4: record.** Three ring buffers ([L-007](../learning-log.md#l-007-ring-buffers)) keep the recent past:
- the last 50 requests: `fetch` and `XMLHttpRequest` are wrapped so each call is noted (method, address, status, time, size; never the body) while the app gets exactly the browser's own answer ([L-020](../learning-log.md#l-020-wrapping-a-browser-function-recording-requests-without-changing-them)); requests to Pinpoint's own server are left out;
- the last 20 errors: uncaught errors, unhandled promise rejections and `console.error`;
- the last 30 steps: clicks, Enter, Space and Esc on stamped elements, each with a short plain name; a step followed within one second by a request that is not a read is marked as one that wrote something, so it is never replayed.

**Step 5: keep WebGL drawings.** It asks every WebGL canvas to keep its drawing, so the widget's pictures can include it (layer 4, Pictures).

**Step 6: fetching the widget.** Once Pinpoint is awake and the page has its body, the loader fetches `widget.js` from the server straight away, with a 5-second limit, so the widget's folded button is the first thing the reviewer sees (D-059). Picking starts only when asked for. If `Alt+C` is pressed before the widget has arrived, the loader's first listener catches it, so the page never sees the keys (D-049), and remembers the ask on the hub (`asked`); the widget then opens with picking on. Only if the server cannot be reached does the loader show a small button of its own in the bottom-right corner, sealed in its own Shadow DOM ([L-005](../learning-log.md#l-005-shadow-dom)), saying "Pinpoint can't connect right now. Try again"; a click tries again and opens with picking on.

**Never in the way.** Everything is wrapped so that no error of the loader's can reach the app.

## 5. A worked example

On the sample app, open `http://localhost:3461/?pp=1`. In the browser's console:

```js
window.__pinpoint.build
// { project: "sample", mode: "build", environment: "local", commit: "3f2a...", changed: true }

window.__pinpoint.requests().at(-1)
// { method: "GET", url: "http://localhost:3461/api/products", status: 200, ms: 14, bytes: 5120, at: "2026-12-18T..." }

window.__pinpoint.setContext({ view: "Monthly" })   // your app may add its own state
```

Open `http://localhost:3461/?pp=0`: the button is gone, and stays gone on every page.

## 6. What exists today

| Part | State |
|---|---|
| Waking on `?pp=1`, remembering, `?pp=0` | **Built and tested** (M1) |
| Ring buffers; recording requests, errors and steps | **Built and tested**; a test fails if the app does not get the browser's own answer back |
| The shield's first listeners | **Built and tested**; used by the widget |
| The button and fetching the widget | **Built and tested**, and checked in Chrome on the sample app |
| Size | **2,960 bytes compressed**, under the 3 KB limit; a test fails above it, or if zod reaches the bundle |
| Waking after a sign-in, and on Open in app's `?pp_open=SAMPLE-3` | **Built**, with no loader change: the widget's sign-in sets the same "woken" mark `?pp=1` sets (D-109), and Open in app's link carries `pp=1` beside `pp_open`, which the widget reads as it starts (D-158). The loader stays under its 3 KB limit |

## 7. How it connects

- **Before it:** the build plugin (layer 1) writes `PINPOINT_BUILD_INFO` into a review build and stamps the elements the steps name.
- **After it:** the widget (layer 4) reads everything through `window.__pinpoint` and sets two things on it: which elements are its own (their clicks are not steps) and the shield's handler.

## 8. How to change or replace it

- **Another framework than Next:** call `startPinpoint` from the earliest script your app runs. Starting later still works, but misses what happened before.
- **Your app's context:** call `window.__pinpoint?.setContext({...})` wherever your app knows its state: up to 20 short plain values. The `?.` makes it do nothing when Pinpoint is off.
- **What must stay the same:** the shape of `window.__pinpoint` (`packages/loader/src/hub.ts`), and the size limit: the loader is on every page of your app.

## 9. Ideas behind it

- [L-005: Shadow DOM](../learning-log.md#l-005-shadow-dom)
- [L-007: Ring buffers](../learning-log.md#l-007-ring-buffers)
- [L-020: Wrapping a browser function: recording requests without changing them](../learning-log.md#l-020-wrapping-a-browser-function-recording-requests-without-changing-them)
- [L-021: An event's journey, and a copy that stays inside](../learning-log.md#l-021-an-events-journey-and-a-copy-that-stays-inside)
