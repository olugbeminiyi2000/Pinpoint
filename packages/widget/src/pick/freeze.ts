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
      for (const name of NAMES) if (own[name] === wrapped[name]) (own as Record<string, unknown>)[name] = real[name];
    },
  };
}
