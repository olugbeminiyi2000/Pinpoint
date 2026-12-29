// Freezing the page (design.md 6.3, D-186): what is on the screen stays there while the reviewer
// moves to comment on it. A tooltip, a menu shown on hover or a message that goes by itself
// disappears as soon as the mouse moves away or a few seconds pass; frozen, it waits.
//
// While the page is frozen:
// - The mouse's moving, entering and leaving do not reach the app (the outline still follows:
//   the picker's own listener is on the same window, and still hears them). Focus that moves
//   is the picker's to keep from the app (picker.ts).
// - The app's timers wait. Every setTimeout, setInterval and requestAnimationFrame the app asks
//   for once the widget has started goes through the freezer: a callback that comes due while
//   frozen is kept, and runs when the page is let go. An interval owes one tick, not one for
//   each time it came due. A timer cleared while frozen never runs.
// - The app's animations and transitions are paused where they are, and play on when let go.
//   New ones are looked for every 200 ms while frozen.
//
// What cannot be held: timers the app asked for before the widget started, libraries that kept
// their own copy of setTimeout, and what the browser draws from CSS :hover alone.
//
// The widget's own timers are never held. Its bundle takes setTimeout and the rest from
// real-timers.ts (esbuild's inject, bundle-options.mjs), as they were before the freezer wrapped
// them, and the widget calls them bare, never as `win.setTimeout` (a lint rule).

const MOVES = ["pointermove", "pointerover", "pointerout", "pointerenter", "pointerleave", "mousemove", "mouseover", "mouseout", "mouseenter", "mouseleave"];
const LOOK_AGAIN_MS = 200;

type Callback = (...args: unknown[]) => void;
type Timers = {
  setTimeout: typeof setTimeout;
  clearTimeout: typeof clearTimeout;
  setInterval: typeof setInterval;
  clearInterval: typeof clearInterval;
  requestAnimationFrame: typeof requestAnimationFrame;
  cancelAnimationFrame: typeof cancelAnimationFrame;
};
const NAMES = ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame"] as const;

export type Freezer = {
  freeze(): void;
  release(): void;
  frozen(): boolean;
  destroy(): void;
};

export function makeFreezer(win: Window, ours: (node: EventTarget | null) => boolean): Freezer {
  const doc = win.document;
  const own = win as unknown as Timers;
  const real = {} as Timers;
  for (const name of NAMES) (real as Record<string, unknown>)[name] = own[name];
  const call = <K extends keyof Timers>(name: K, ...args: unknown[]) => (real[name] as unknown as (...a: unknown[]) => unknown).apply(win, args);

  let frozen = false;
  // What came due while frozen, by the id the app was given, in the order it came due.
  const held = new Map<unknown, () => void>();
  const owed = new Map<unknown, () => void>();
  const frames = new Map<unknown, (time: number) => void>();
  let paused: Animation[] = [];
  let looking: unknown = null;

  const wrapped: Timers = {
    setTimeout: ((handler: unknown, ms?: number, ...args: unknown[]) => {
      if (typeof handler !== "function") return call("setTimeout", handler, ms, ...args);
      const id = call("setTimeout", () => {
        const run = () => (handler as Callback)(...args);
        if (frozen) held.set(id, run);
        else run();
      }, ms);
      return id;
    }) as typeof setTimeout,
    clearTimeout: ((id: unknown) => {
      held.delete(id);
      call("clearTimeout", id);
    }) as typeof clearTimeout,
    setInterval: ((handler: unknown, ms?: number, ...args: unknown[]) => {
      if (typeof handler !== "function") return call("setInterval", handler, ms, ...args);
      const id = call("setInterval", () => {
        const run = () => (handler as Callback)(...args);
        if (frozen) owed.set(id, run);
        else run();
      }, ms);
      return id;
    }) as typeof setInterval,
    clearInterval: ((id: unknown) => {
      owed.delete(id);
      call("clearInterval", id);
    }) as typeof clearInterval,
    requestAnimationFrame: ((callback: FrameRequestCallback) => {
      const id = call("requestAnimationFrame", (time: number) => {
        if (frozen) frames.set(id, callback);
        else callback(time);
      });
      return id;
    }) as typeof requestAnimationFrame,
    cancelAnimationFrame: ((id: number) => {
      frames.delete(id);
      call("cancelAnimationFrame", id);
    }) as typeof cancelAnimationFrame,
  };
  for (const name of NAMES) (own as Record<string, unknown>)[name] = wrapped[name];

  const appsAnimation = (animation: Animation) => {
    const target = (animation.effect as KeyframeEffect | null)?.target ?? null;
    return target !== null && !ours(target);
  };
  const pauseAnimations = () => {
    if (typeof doc.getAnimations !== "function") return;
    for (const animation of doc.getAnimations()) {
      if (animation.playState !== "running" || !appsAnimation(animation)) continue;
      animation.pause();
      paused.push(animation);
    }
  };

  const hold = (event: Event) => {
    if (frozen && !ours(event.target)) event.stopPropagation();
  };
  for (const type of MOVES) win.addEventListener(type, hold, { capture: true });

  function release() {
    if (!frozen) return;
    frozen = false;
    if (looking !== null) call("clearInterval", looking);
    looking = null;
    for (const animation of paused) if (animation.playState === "paused") animation.play();
    paused = [];
    // Each on its own turn, as a timer would have: one that fails does not stop the others.
    const due = [...held.values(), ...owed.values()];
    held.clear();
    owed.clear();
    for (const run of due) call("setTimeout", run, 0);
    const waiting = [...frames.values()];
    frames.clear();
    if (waiting.length) call("requestAnimationFrame", (time: number) => waiting.forEach((callback) => callback(time)));
  }

  return {
    freeze() {
      if (frozen) return;
      frozen = true;
      pauseAnimations();
      looking = call("setInterval", pauseAnimations, LOOK_AGAIN_MS);
    },
    release,
    frozen: () => frozen,
    destroy() {
      release();
      for (const type of MOVES) win.removeEventListener(type, hold, { capture: true });
      // Put back only what is still ours: something else may have wrapped them since.
      for (const name of NAMES) if (own[name] === wrapped[name]) (own as Record<string, unknown>)[name] = real[name];
    },
  };
}
