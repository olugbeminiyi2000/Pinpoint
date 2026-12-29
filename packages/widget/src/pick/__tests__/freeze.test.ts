// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeFreezer, type Freezer } from "../freeze";

let freezer: Freezer;
let widget: HTMLElement;
const ours = (node: EventTarget | null) => node instanceof Node && widget.contains(node);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame"] });
  document.body.innerHTML = `<button id="app">Save</button><div id="widget"><button>Pinpoint</button></div>`;
  widget = document.getElementById("widget")!;
  freezer = makeFreezer(window, ours);
});
afterEach(() => {
  freezer.destroy();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("freezing the page (D-186)", () => {
  it("keeps the app's timer that comes due while frozen, and runs it when let go", () => {
    const gone = vi.fn();
    window.setTimeout(gone, 3000);
    freezer.freeze();
    vi.advanceTimersByTime(5000);
    expect(gone).not.toHaveBeenCalled();
    freezer.release();
    expect(gone).not.toHaveBeenCalled(); // on its own turn, as a timer would
    vi.advanceTimersByTime(0);
    expect(gone).toHaveBeenCalledTimes(1);
  });
  it("leaves timers alone when not frozen, and passes their arguments on", () => {
    const ran = vi.fn();
    window.setTimeout(ran, 100, "a", 2);
    vi.advanceTimersByTime(100);
    expect(ran).toHaveBeenCalledWith("a", 2);
  });
  it("never runs a timer the app clears while frozen", () => {
    const gone = vi.fn();
    const id = window.setTimeout(gone, 100);
    freezer.freeze();
    vi.advanceTimersByTime(200);
    window.clearTimeout(id);
    freezer.release();
    vi.advanceTimersByTime(100);
    expect(gone).not.toHaveBeenCalled();
  });
  it("an interval owes one tick, not one for each time it came due", () => {
    const tick = vi.fn();
    const id = window.setInterval(tick, 100);
    freezer.freeze();
    vi.advanceTimersByTime(1000);
    expect(tick).not.toHaveBeenCalled();
    freezer.release();
    vi.advanceTimersByTime(0);
    expect(tick).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(100);
    expect(tick).toHaveBeenCalledTimes(2);
    window.clearInterval(id);
  });
  it("holds the app's animation frames, and draws them once let go", () => {
    const draw = vi.fn();
    freezer.freeze();
    window.requestAnimationFrame(draw);
    vi.advanceTimersByTime(100);
    expect(draw).not.toHaveBeenCalled();
    freezer.release();
    vi.advanceTimersByTime(20);
    expect(draw).toHaveBeenCalledTimes(1);
  });
  it("keeps the mouse's moving and leaving from the app, but not from the widget or the window", () => {
    const app = document.getElementById("app")!;
    const appSaw = vi.fn();
    const windowSaw = vi.fn();
    const widgetSaw = vi.fn();
    app.addEventListener("pointerleave", appSaw);
    document.addEventListener("mousemove", appSaw);
    window.addEventListener("pointermove", windowSaw, { capture: true });
    widget.addEventListener("pointermove", widgetSaw);
    freezer.freeze();
    app.dispatchEvent(new Event("pointerleave"));
    app.dispatchEvent(new Event("mousemove", { bubbles: true }));
    app.dispatchEvent(new Event("pointermove", { bubbles: true }));
    widget.firstElementChild!.dispatchEvent(new Event("pointermove", { bubbles: true }));
    expect(appSaw).not.toHaveBeenCalled();
    expect(windowSaw).toHaveBeenCalledTimes(2); // the picker's outline still follows
    expect(widgetSaw).toHaveBeenCalledTimes(1);
    freezer.release();
    app.dispatchEvent(new Event("pointerleave"));
    expect(appSaw).toHaveBeenCalledTimes(1);
    window.removeEventListener("pointermove", windowSaw, { capture: true });
  });
  it("pauses the app's running animations, not the widget's, and plays them on when let go", () => {
    const animation = (target: Element, playState: AnimationPlayState) => {
      const a = { effect: { target }, playState, pause: vi.fn(() => (a.playState = "paused")), play: vi.fn(() => (a.playState = "running")) };
      return a;
    };
    const app = document.getElementById("app")!;
    const fading = animation(app, "running");
    const mine = animation(widget.firstElementChild!, "running");
    const done = animation(app, "finished");
    const later = animation(app, "running");
    const all = [fading, mine, done];
    document.getAnimations = () => all as unknown as Animation[];
    freezer.freeze();
    expect(fading.pause).toHaveBeenCalled();
    expect(mine.pause).not.toHaveBeenCalled();
    expect(done.pause).not.toHaveBeenCalled();
    // One that starts while frozen is caught at the next look.
    all.push(later);
    vi.advanceTimersByTime(200);
    expect(later.pause).toHaveBeenCalled();
    freezer.release();
    expect(fading.play).toHaveBeenCalled();
    expect(later.play).toHaveBeenCalled();
    expect(done.play).not.toHaveBeenCalled();
  });
  it("puts the page's timers back when the widget goes", () => {
    const wrapped = window.setTimeout;
    freezer.destroy();
    expect(window.setTimeout).not.toBe(wrapped);
    const ran = vi.fn();
    window.setTimeout(ran, 10);
    freezer.freeze(); // gone: nothing is held any more
    vi.advanceTimersByTime(10);
    expect(ran).toHaveBeenCalled();
  });
});
