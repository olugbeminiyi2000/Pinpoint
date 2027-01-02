import type { Rect } from "@pinpointjs/shared";
import { shieldEvent } from "../isolation/shield";
import { anchorOf } from "./anchor";
import { makeFreezer } from "./freeze";
import { holdStill } from "./hold-still";
import { plainName } from "./plain-name";
import { seeThroughStamped, stampedAt, stampedAtFrozen, stampedBigger, stampedHolding, stampedNeighbour, stampedSmaller } from "./stamped";
import { wordsFromSelection, type PickedWords } from "./words";
import type { Picked } from "../send/new-comment";
import type { ScreenBox } from "../picture/take-pictures";

export type Outline = { element: Element | null; name: string | null; box: ScreenBox; area: boolean; locked: boolean } | null;
export type Point = { x: number; y: number };

export type PickerEvents = {
  onOutline(outline: Outline): void;
  onMenu(point: Point | null): void;
  onComment(picked: Picked): void;
  onPickingChange(picking: boolean): void;
  onWords(words: PickedWords | null): void;
  onFrozenChange(frozen: boolean): void;
};

const typingOnPage = (event: Event) => {
  const inner = event.composedPath()[0];
  return inner instanceof Element && inner.closest("input, textarea, select, [contenteditable]:not([contenteditable=false])") !== null;
};
const FOCUS = new Set(["focusin", "focusout", "focus", "blur"]);
const PRESSES = new Set(["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "contextmenu", "auxclick", "touchstart", "touchend"]);
const DRAG_START_PX = 6;

const round = (n: number) => Math.round(n * 100) / 100;
const screenBoxOf = (el: Element): ScreenBox => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};
export const boxWithin = (element: Element, part: Rect | null): ScreenBox => {
  const r = screenBoxOf(element);
  return part ? { x: r.x + part.x, y: r.y + part.y, w: part.w, h: part.h } : r;
};
const sameBox = (a: ScreenBox, b: ScreenBox) => Math.abs(a.x - b.x) < 0.1 && Math.abs(a.y - b.y) < 0.1 && Math.abs(a.w - b.w) < 0.1 && Math.abs(a.h - b.h) < 0.1;
const inside = (box: ScreenBox, p: Point) => p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h;

const keysOwnedAt = (event: Event) => {
  const inner = event.composedPath()[0];
  return inner instanceof Element && inner.closest("textarea, input, select, [role=menu], [role=dialog], form") !== null;
};

export type Picker = {
  intercept(event: Event): boolean;
  start(): void;
  stop(): void;
  picking(): boolean;
  comment(): void;
  closeMenu(): void;
  resume(keepSelection: boolean): void;
  pickWords(words: PickedWords): void;
  freeze(on: boolean): void;
  frozen(): boolean;
  destroy(): void;
};

export function makePicker(win: Window, ours: (node: EventTarget | null) => boolean, events: PickerEvents): Picker {
  const doc = win.document;
  let picking = false;
  let paused = false;
  let current: Element | null = null;
  let locked = false;
  let part: Rect | null = null;
  const trail: Element[] = [];
  let drag: { x: number; y: number; box: ScreenBox | null } | null = null;
  let lastPoint: Point | null = null;
  let menuOpen = false;
  let swallowClick = false;
  let frame = 0;
  let letGo: (() => void) | null = null;
  let drawnAt: ScreenBox | null = null;
  const freezer = makeFreezer(win, ours);
  let seeThrough: Element[] = [];
  const at = (x: number, y: number) => (freezer.frozen() ? stampedAtFrozen(doc, x, y, ours, seeThrough) : stampedAt(doc, x, y, ours));
  const freeze = (on: boolean) => {
    if (on === freezer.frozen() || (on && !picking)) return;
    if (on) freezer.freeze();
    else freezer.release();
    seeThrough = on ? seeThroughStamped(doc, ours) : [];
    events.onFrozenChange(on);
  };

  const draw = () => {
    if (!current) {
      drawnAt = null;
      return events.onOutline(null);
    }
    drawnAt = boxWithin(current, part);
    events.onOutline({ element: current, name: plainName(current), box: drawnAt, area: part !== null, locked });
    if (!frame) frame = requestAnimationFrame(follow);
  };
  function follow() {
    frame = 0;
    if (!current || !(picking || paused)) return;
    if (!current.isConnected) return show(null, false);
    const box = boxWithin(current, part);
    if (!drawnAt || !sameBox(box, drawnAt)) draw();
    else frame = requestAnimationFrame(follow);
  }
  const menu = (point: Point | null) => {
    menuOpen = point !== null;
    events.onMenu(point);
  };
  const show = (element: Element | null, lock: boolean, keepTrail = false) => {
    if (!keepTrail) trail.length = 0;
    current = element;
    locked = lock && element !== null;
    part = null;
    draw();
  };
  const followMouse = () => show(lastPoint ? at(lastPoint.x, lastPoint.y) : null, false);

  function start() {
    if (picking) return;
    picking = true;
    paused = false;
    letGo = holdStill(doc);
    events.onWords(null);
    events.onPickingChange(true);
    followMouse();
  }
  function stop() {
    if (!picking) return;
    picking = false;
    paused = false;
    drag = null;
    freeze(false);
    letGo?.();
    letGo = null;
    menu(null);
    show(null, false);
    events.onPickingChange(false);
  }

  function comment() {
    if (!current) return;
    menu(null);
    const anchor = anchorOf(current, win, { words: null, area: part });
    paused = true;
    locked = true;
    draw();
    events.onComment({ element: current, name: plainName(current), anchor, box: boxWithin(current, part), part });
  }

  const onMove = (event: PointerEvent) => {
    lastPoint = { x: event.clientX, y: event.clientY };
    if (!picking || paused) return;
    if (drag) {
      const x = Math.min(drag.x, event.clientX);
      const y = Math.min(drag.y, event.clientY);
      const w = Math.abs(event.clientX - drag.x);
      const h = Math.abs(event.clientY - drag.y);
      if (drag.box || w > DRAG_START_PX || h > DRAG_START_PX) {
        drag.box = { x, y, w, h };
        events.onOutline({ element: null, name: null, box: drag.box, area: true, locked: false });
      }
      return;
    }
    if (locked || menuOpen || ours(event.target)) return;
    const element = at(event.clientX, event.clientY);
    if (element !== current) show(element, false);
  };
  const onSelectionEnd = (event: Event) => {
    if (picking || ours(event.target)) return;
    setTimeout(() => events.onWords(wordsFromSelection(win.getSelection())), 0);
  };
  win.addEventListener("pointermove", onMove, { capture: true, passive: true });
  doc.addEventListener("mouseup", onSelectionEnd);
  doc.addEventListener("keyup", onSelectionEnd);

  const selectArea = (box: ScreenBox, release: Point) => {
    const element = stampedHolding(doc, box, ours);
    if (!element) return show(null, false);
    const r = element.getBoundingClientRect();
    current = element;
    locked = true;
    trail.length = 0;
    part = { x: round(box.x - r.left), y: round(box.y - r.top), w: round(box.w), h: round(box.h) };
    draw();
    menu(release);
  };

  const onKey = (event: KeyboardEvent): boolean => {
    if (event.type !== "keydown") return false;
    if (event.altKey && !event.ctrlKey && !event.metaKey && event.code === "KeyC") {
      if (picking) stop();
      else start();
      event.preventDefault();
      return true;
    }
    if (!picking || paused) return false;
    const key = event.key;
    if (key === "Escape") {
      if (menuOpen) menu(null);
      else if (locked) followMouse();
      else stop();
    } else if (key === "Enter" && current) comment();
    else if ((key === "f" || key === "F") && !event.altKey && !event.ctrlKey && !event.metaKey && !typingOnPage(event)) freeze(!freezer.frozen());
    else if (key === "ArrowUp" && current) {
      const parent = stampedBigger(current);
      if (parent) {
        const from = current;
        show(parent, true, true);
        trail.push(from);
      }
    } else if (key === "ArrowDown" && current) {
      const child = trail.pop() ?? stampedSmaller(current);
      if (child) show(child, true, true);
    } else if ((key === "ArrowLeft" || key === "ArrowRight") && current) {
      const next = stampedNeighbour(current, key === "ArrowLeft" ? -1 : 1);
      if (next) show(next, true);
    } else return false;
    if (menuOpen && key !== "Escape") menu(null);
    event.preventDefault();
    return true;
  };

  const underPress = (point: Point) => (!locked && current ? current : at(point.x, point.y));

  const onPress = (event: Event): boolean => {
    if (!PRESSES.has(event.type)) return false;
    if (ours(event.target)) return false;
    if (event.cancelable) event.preventDefault();
    if (paused) return true;
    const pointer = event as PointerEvent;
    const point = { x: pointer.clientX, y: pointer.clientY };
    if (event.type === "pointerdown") {
      if (menuOpen && pointer.button === 0) menu(null);
      drag = pointer.button === 0 ? { x: point.x, y: point.y, box: null } : null;
    } else if (event.type === "pointerup" && drag) {
      const box = drag.box;
      drag = null;
      if (box) {
        swallowClick = true;
        selectArea(box, point);
      } else draw();
    } else if (event.type === "click") {
      if (swallowClick) swallowClick = false;
      else show(underPress(point), true);
    } else if (event.type === "contextmenu") {
      if (!(locked && current && inside(boxWithin(current, part), point))) show(underPress(point), true);
      if (current) menu(point);
    }
    return true;
  };

  return {
    intercept(event) {
      if (event.type === "keydown" && ours(event.target) && !keysOwnedAt(event)) {
        const key = (event as KeyboardEvent).key;
        if (key !== "Enter" && key !== " " && onKey(event as KeyboardEvent)) return true;
      }
      if (shieldEvent(event, ours)) return true;
      if (freezer.frozen() && FOCUS.has(event.type)) return true;
      if (event.type.startsWith("key")) return onKey(event as KeyboardEvent);
      if (picking) return onPress(event);
      return false;
    },
    start,
    stop,
    picking: () => picking,
    comment,
    closeMenu: () => menu(null),
    resume(keepSelection) {
      paused = false;
      freeze(false);
      if (!picking) return show(null, false);
      if (keepSelection) draw();
      else followMouse();
    },
    pickWords(picked) {
      events.onWords(null);
      const r = picked.element.getBoundingClientRect();
      current = picked.element;
      part = { x: round(picked.box.left - r.left), y: round(picked.box.top - r.top), w: round(picked.box.width), h: round(picked.box.height) };
      locked = true;
      const anchor = anchorOf(current, win, { words: picked.words, area: null });
      paused = true;
      draw();
      events.onComment({ element: current, name: plainName(current), anchor, box: boxWithin(current, part), part });
    },
    freeze,
    frozen: () => freezer.frozen(),
    destroy() {
      stop();
      freezer.destroy();
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      win.removeEventListener("pointermove", onMove, { capture: true });
      doc.removeEventListener("mouseup", onSelectionEnd);
      doc.removeEventListener("keyup", onSelectionEnd);
    },
  };
}
