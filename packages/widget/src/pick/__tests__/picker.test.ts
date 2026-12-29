// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeHost, type WidgetHost } from "../../isolation/host";
import { makePicker, type Picker, type PickerEvents } from "../picker";

let host: WidgetHost;
let picker: Picker;
let events: PickerEvents;
// The loader's first listener, as in start.ts.
const first = (event: Event) => {
  if (picker.intercept(event)) event.stopImmediatePropagation();
};
const TYPES = ["click", "pointerdown", "pointerup", "contextmenu", "keydown", "focusin"];
let under: Element;

beforeEach(() => {
  document.body.innerHTML = `<div data-pp="card:1:1"><button data-pp="save:2:2">Save</button><button data-pp="undo:3:3">Undo</button></div>`;
  // jsdom draws nothing: every stamped element gets a box, and the point is always over `under`.
  // The card holds its two buttons, side by side.
  const boxes: Record<string, [number, number, number, number]> = { "card:1:1": [0, 0, 300, 100], "save:2:2": [0, 0, 100, 20], "undo:3:3": [110, 0, 100, 20] };
  document.querySelectorAll("[data-pp]").forEach((el) => {
    const [x, y, w, h] = boxes[el.getAttribute("data-pp")!]!;
    el.getBoundingClientRect = () => ({ x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON() {} }) as DOMRect;
  });
  under = document.querySelector("button")!;
  document.elementsFromPoint = () => [under];
  for (const t of TYPES) window.addEventListener(t, first, true);
  host = makeHost(document);
  events = { onOutline: vi.fn(), onMenu: vi.fn(), onComment: vi.fn(), onPickingChange: vi.fn(), onWords: vi.fn(), onFrozenChange: vi.fn() };
  picker = makePicker(window, host.ours, events);
});
afterEach(() => {
  for (const t of TYPES) window.removeEventListener(t, first, true);
  picker.destroy();
  host.destroy();
  document.body.innerHTML = "";
});

const key = (init: KeyboardEventInit, target: EventTarget = document.body) => {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, composed: true, ...init });
  target.dispatchEvent(event);
  return event;
};

describe("picking (design.md 6.3)", () => {
  it("turns on and off with Alt+C, which the app never sees", () => {
    const appSaw = vi.fn();
    document.addEventListener("keydown", appSaw);
    key({ key: "c", code: "KeyC", altKey: true });
    expect(picker.picking()).toBe(true);
    key({ key: "c", code: "KeyC", altKey: true });
    expect(picker.picking()).toBe(false);
    expect(appSaw).not.toHaveBeenCalled();
  });
  it("stops presses on the app while picking, so a button is not pressed", () => {
    const pressed = vi.fn();
    const button = document.querySelector("button")!;
    button.addEventListener("click", pressed);
    picker.start();
    const click = new MouseEvent("click", { bubbles: true, cancelable: true, composed: true });
    button.dispatchEvent(click);
    expect(pressed).not.toHaveBeenCalled();
    expect(click.defaultPrevented).toBe(true);
  });
  it("leaves the app's presses alone when not picking", () => {
    const pressed = vi.fn();
    document.querySelector("button")!.addEventListener("click", pressed);
    document.querySelector("button")!.click();
    expect(pressed).toHaveBeenCalledTimes(1);
  });
  it("Esc stops picking without reaching the app, when nothing is selected", () => {
    const appSaw = vi.fn();
    document.addEventListener("keydown", appSaw);
    picker.start();
    const esc = key({ key: "Escape" });
    expect(picker.picking()).toBe(false);
    expect(appSaw).not.toHaveBeenCalled();
    expect(esc.defaultPrevented).toBe(true);
  });
});

const press = (type: "click" | "contextmenu", target: Element = under) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: 5, clientY: 5, button: type === "click" ? 0 : 2 });
  target.dispatchEvent(event);
  return event;
};
const lastOutline = () => (events.onOutline as ReturnType<typeof vi.fn>).mock.lastCall?.[0];
const lastMenu = () => (events.onMenu as ReturnType<typeof vi.fn>).mock.lastCall?.[0];
const outlined = () => lastOutline()?.element?.getAttribute("data-pp") ?? null;

describe("selecting, then commenting (D-049)", () => {
  it("a click selects: the outline stays, and no form opens", () => {
    picker.start();
    press("click");
    expect(outlined()).toBe("save:2:2");
    expect(lastOutline().locked).toBe(true);
    expect(events.onComment).not.toHaveBeenCalled();
  });
  it("a click selects what the outline shows, even if the click's place lands across its edge", () => {
    picker.start();
    window.dispatchEvent(new MouseEvent("pointermove", { clientX: 5.6, clientY: 5 }));
    expect(outlined()).toBe("save:2:2");
    // The click's whole-pixel place is just outside the small element.
    under = document.querySelector("[data-pp='card:1:1']")!;
    press("click");
    expect(outlined()).toBe("save:2:2");
    expect(lastOutline().locked).toBe(true);
  });
  it("follows its element when the page moves it without a scroll event (D-050)", () => {
    // The browser's frames, run by hand.
    const frames: FrameRequestCallback[] = [];
    window.requestAnimationFrame = (cb) => frames.push(cb);
    window.cancelAnimationFrame = () => {};
    const nextFrame = () => frames.splice(0).forEach((cb) => cb(0));
    picker.start();
    press("click");
    expect(lastOutline().box.y).toBe(0);
    // Pulled down 60 px past the page's top: the element moves, and no scroll event comes.
    under.getBoundingClientRect = () => ({ x: 0, y: 60, left: 0, top: 60, width: 100, height: 20, right: 100, bottom: 80, toJSON() {} }) as DOMRect;
    nextFrame();
    expect(lastOutline().box.y).toBe(60);
    expect(lastOutline().locked).toBe(true);
    // Unmoved: no redraw.
    const drawn = (events.onOutline as ReturnType<typeof vi.fn>).mock.calls.length;
    nextFrame();
    expect((events.onOutline as ReturnType<typeof vi.fn>).mock.calls.length).toBe(drawn);
    // Gone from the page: the outline goes too.
    under.remove();
    nextFrame();
    expect(lastOutline()).toBeNull();
  });
  it("a right-click on the selection opens the menu, which the app never sees", () => {
    const appSaw = vi.fn();
    document.addEventListener("contextmenu", appSaw);
    picker.start();
    press("click");
    const right = press("contextmenu");
    expect(lastMenu()).toEqual({ x: 5, y: 5 });
    expect(right.defaultPrevented).toBe(true);
    expect(appSaw).not.toHaveBeenCalled();
    expect(outlined()).toBe("save:2:2");
  });
  it("the menu's Comment opens the form on the selection, and the outline stays", () => {
    picker.start();
    press("click");
    press("contextmenu");
    picker.comment();
    expect(events.onComment).toHaveBeenCalledTimes(1);
    expect((events.onComment as ReturnType<typeof vi.fn>).mock.lastCall![0].name).toBe("Button: Save");
    expect(lastMenu()).toBeNull();
    expect(outlined()).toBe("save:2:2");
  });
  it("Enter comments on the selection at once", () => {
    picker.start();
    press("click");
    key({ key: "Enter" });
    expect(events.onComment).toHaveBeenCalledTimes(1);
  });
  it("while the form is open, a click on the page changes nothing", () => {
    picker.start();
    press("click");
    key({ key: "Enter" });
    under = document.querySelectorAll("button")[1]!;
    press("click");
    expect(outlined()).toBe("save:2:2");
  });
  it("Cancel keeps the selection; sending lets go of it", () => {
    picker.start();
    press("click");
    key({ key: "Enter" });
    picker.resume(true);
    expect(lastOutline().locked).toBe(true);
    key({ key: "Enter" });
    picker.resume(false);
    expect(lastOutline()?.locked ?? false).toBe(false);
  });
  it("Up passes over holders drawn exactly over the selection, or elsewhere; Down passes through them (D-051)", () => {
    const card = document.querySelector("[data-pp='card:1:1']")!;
    const save = document.querySelector("[data-pp='save:2:2']")!;
    // A wrapper exactly over the save button, and a portal-like holder whose box is a strip elsewhere.
    const portal = document.createElement("div");
    portal.setAttribute("data-pp-at", "portal:4:4");
    const wrapper = document.createElement("div");
    wrapper.setAttribute("data-pp-at", "wrapper:5:5");
    card.replaceChild(portal, save);
    portal.append(wrapper);
    wrapper.append(save);
    const at = (el: Element, x: number, y: number, w: number, h: number) => {
      el.getBoundingClientRect = () => ({ x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON() {} }) as DOMRect;
    };
    at(wrapper, 0, 0, 100, 20);
    at(portal, 0, 900, 1280, 2);
    picker.start();
    press("click");
    key({ key: "ArrowUp" });
    expect(outlined()).toBe("card:1:1");
    // With no way back to follow, Down goes to the first visibly smaller element inside.
    picker.stop();
    picker.start();
    under = card;
    press("click");
    expect(outlined()).toBe("card:1:1");
    at(portal, 0, 0, 300, 100); // now drawn exactly over the card: passed through
    key({ key: "ArrowDown" });
    expect(outlined()).toBe("save:2:2");
  });
  it("the keys still steer picking while the focus is on Pinpoint's toolbar (D-051)", () => {
    const button = document.createElement("button");
    host.mount.append(button);
    button.focus();
    picker.start();
    press("click");
    const up = new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true, composed: true });
    button.dispatchEvent(up);
    expect(outlined()).toBe("card:1:1");
    // Enter stays with the focused button.
    const enter = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, composed: true });
    button.dispatchEvent(enter);
    expect(events.onComment).not.toHaveBeenCalled();
    // In the form, the keys are the form's.
    const form = document.createElement("form");
    const box = document.createElement("textarea");
    form.append(box);
    host.mount.append(form);
    box.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true, composed: true }));
    expect(outlined()).toBe("card:1:1");
  });
  it("looks through an open menu's invisible sheet to the page beneath it (D-052)", () => {
    // The menu's portal is a strip below the page; its sheet covers the whole screen.
    const portal = document.createElement("div");
    portal.setAttribute("data-pp-at", "portal:4:4");
    portal.getBoundingClientRect = () => ({ x: 0, y: 900, left: 0, top: 900, width: 1280, height: 2, right: 1280, bottom: 902, toJSON() {} }) as DOMRect;
    const sheet = document.createElement("div");
    portal.append(sheet);
    document.body.append(portal);
    document.elementsFromPoint = () => [sheet, under, document.body];
    picker.start();
    press("click");
    expect(outlined()).toBe("save:2:2");
  });
  it("a drag without Shift selects an area (D-051)", () => {
    picker.start();
    const send = (type: string, x: number, y: number) => {
      const init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0 };
      (type === "pointermove" ? window : under).dispatchEvent(new MouseEvent(type, init));
    };
    send("pointerdown", 10, 5);
    send("pointermove", 60, 15);
    expect(lastOutline().area).toBe(true);
    send("pointerup", 60, 15);
    expect(lastMenu()).toEqual({ x: 60, y: 15 });
  });
  it("holds the page still while picking, and puts the page's own setting back (D-051)", () => {
    document.documentElement.style.setProperty("overscroll-behavior", "contain");
    picker.start();
    expect(document.documentElement.style.getPropertyValue("overscroll-behavior")).toBe("none");
    picker.stop();
    expect(document.documentElement.style.getPropertyValue("overscroll-behavior")).toBe("contain");
    document.documentElement.removeAttribute("style");
    picker.start();
    picker.stop();
    expect(document.documentElement.hasAttribute("style")).toBe(false);
  });
  it("arrows: up to the holder, down back again, right and left to the neighbours", () => {
    picker.start();
    press("click");
    key({ key: "ArrowUp" });
    expect(outlined()).toBe("card:1:1");
    key({ key: "ArrowDown" });
    expect(outlined()).toBe("save:2:2");
    key({ key: "ArrowRight" });
    expect(outlined()).toBe("undo:3:3");
    key({ key: "ArrowLeft" });
    expect(outlined()).toBe("save:2:2");
  });
  it("Esc closes the menu first, then lets go of the selection, then stops", () => {
    picker.start();
    press("click");
    press("contextmenu");
    key({ key: "Escape" });
    expect(lastMenu()).toBeNull();
    expect(picker.picking()).toBe(true);
    expect(lastOutline().locked).toBe(true);
    key({ key: "Escape" });
    expect(picker.picking()).toBe(true);
    expect(lastOutline()?.locked ?? false).toBe(false);
    key({ key: "Escape" });
    expect(picker.picking()).toBe(false);
  });
});

describe("freezing the page (D-186)", () => {
  it("F freezes the page while picking and lets it go again, and the app never sees the F", () => {
    const appSaw = vi.fn();
    document.addEventListener("keydown", appSaw);
    key({ key: "f" });
    expect(picker.frozen()).toBe(false); // not picking: the F is the page's
    expect(appSaw).toHaveBeenCalledTimes(1);
    picker.start();
    key({ key: "f" });
    expect(picker.frozen()).toBe(true);
    expect(events.onFrozenChange).toHaveBeenLastCalledWith(true);
    key({ key: "F", shiftKey: true });
    expect(picker.frozen()).toBe(false);
    expect(events.onFrozenChange).toHaveBeenLastCalledWith(false);
    expect(appSaw).toHaveBeenCalledTimes(1);
  });
  it("an F typed into one of the page's boxes stays a letter", () => {
    document.body.insertAdjacentHTML("beforeend", `<input id="name" />`);
    picker.start();
    const typed = key({ key: "f" }, document.getElementById("name")!);
    expect(picker.frozen()).toBe(false);
    expect(typed.defaultPrevented).toBe(false);
  });
  it("keeps focus moving on the page from the app while frozen", () => {
    const left = vi.fn();
    document.addEventListener("focusin", left);
    picker.start();
    picker.freeze(true);
    document.querySelector("button")!.dispatchEvent(new FocusEvent("focusin", { bubbles: true, composed: true }));
    expect(left).not.toHaveBeenCalled();
    picker.freeze(false);
    document.querySelector("button")!.dispatchEvent(new FocusEvent("focusin", { bubbles: true, composed: true }));
    expect(left).toHaveBeenCalledTimes(1);
  });
  it("lets go when the form closes or picking stops, and never freezes outside picking", () => {
    picker.freeze(true);
    expect(picker.frozen()).toBe(false);
    picker.start();
    press("click");
    picker.freeze(true);
    key({ key: "Enter" });
    expect(picker.frozen()).toBe(true); // still frozen while the comment is written
    picker.resume(true);
    expect(picker.frozen()).toBe(false);
    picker.freeze(true);
    picker.stop();
    expect(picker.frozen()).toBe(false);
  });
  it("on a frozen page, a tooltip the mouse passes through can be chosen; the smallest under the mouse wins", () => {
    // A chart's tooltip: drawn with pointer-events none, so the browser leaves it out of what is
    // under the mouse. Here it sits over the save button; a see-through layer covers everything.
    document.body.insertAdjacentHTML("beforeend", `<div data-pp="tip:4:4" style="pointer-events: none">3 Dec</div><div data-pp="layer:5:5" style="pointer-events: none"></div><div data-pp="gone:6:6" style="pointer-events: none; visibility: hidden"></div><div data-pp="under:7:7"></div>`);
    const box = (id: string, x: number, y: number, w: number, h: number) => {
      document.querySelector(`[data-pp='${id}']`)!.getBoundingClientRect = () => ({ x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON() {} }) as DOMRect;
    };
    box("tip:4:4", 2, 2, 50, 10);
    box("layer:5:5", 0, 0, 2000, 2000);
    box("gone:6:6", 3, 3, 5, 5);
    // An ordinary element covered by others: the browser does not give it, and neither does freezing.
    box("under:7:7", 4, 4, 3, 3);
    const move = () => window.dispatchEvent(new MouseEvent("pointermove", { clientX: 5, clientY: 5 }));
    picker.start();
    move();
    expect(outlined()).toBe("save:2:2"); // not frozen: what the browser says is under the mouse
    picker.freeze(true);
    move();
    expect(outlined()).toBe("tip:4:4");
    picker.freeze(false);
    move();
    expect(outlined()).toBe("save:2:2");
  });
  it("puts the page's timers back when the widget goes", () => {
    const wrapped = window.setTimeout;
    picker.destroy();
    expect(window.setTimeout).not.toBe(wrapped);
  });
});

describe("the event shield (design.md 6.1)", () => {
  it("hides the widget's events from the app, and hands the widget a copy that stays inside it", () => {
    const appSaw = vi.fn();
    document.addEventListener("click", appSaw, true);
    const button = document.createElement("button");
    host.mount.append(button);
    const widgetSaw = vi.fn();
    button.addEventListener("click", (e) => widgetSaw(e.isTrusted, e.composed));
    button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true }));
    expect(appSaw).not.toHaveBeenCalled();
    // The original, stopped at the window, never reached the button; the copy did.
    expect(widgetSaw).toHaveBeenCalledTimes(1);
    expect(widgetSaw).toHaveBeenCalledWith(false, false);
  });
  it("cancels the real Esc when the widget cancels its copy", () => {
    const textarea = document.createElement("textarea");
    host.mount.append(textarea);
    textarea.addEventListener("keydown", (e) => e.preventDefault());
    const esc = key({ key: "Escape" }, textarea);
    expect(esc.defaultPrevented).toBe(true);
  });
});
