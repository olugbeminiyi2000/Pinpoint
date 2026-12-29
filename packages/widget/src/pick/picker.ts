// Picking (design.md 6.3, D-049): what happens to the page's own events while the reviewer picks.
//
// The loader's first listeners hand every press, key, focus and input event to `intercept`.
// - Events that start in the widget go to the event shield (isolation/shield.ts).
// - Alt+C turns picking on and off, anywhere on the page. Opening Pinpoint turns it on.
// - While picking, presses on the app are stopped and cancelled, so picking a button does not
//   press it and a dialog does not see a click outside it.
//
// Two steps, so the reviewer always sees what they are about to comment on:
// 1. Select. The outline follows the mouse. A click selects: the outline stays where it is and
//    stops following. A drag selects an area. The arrows move the outline: up to the visibly
//    bigger element around it, down into it (or back the way up came), left and right to the
//    elements beside it. Esc lets go of a selection, and a second Esc stops picking.
// 2. Comment. A right-click opens the menu of kinds; Enter opens the form at once, as a change.
//    While the form is open, picking is paused and the outline stays on the selection.
//
// The outline follows the mouse through a separate listener on the page (pointer moves are not
// stopped: the page under the outline still responds to hovering). The mouse wheel scrolls.
//
// F freezes the page while picking (pick/freeze.ts, D-186): a tooltip or a message that would go
// stays, so it can be commented on. F again, the bar's Freeze button, the form closing or picking
// stopping lets it go. While frozen, focus moving on the page is kept from the app too, so a
// tooltip that closes when its button loses focus stays open.
//
// The outline follows its element too. While one is drawn, the element's place is read once a
// frame and the outline redrawn when it moved. A scroll event alone is not enough: a page pulled
// past its top (the elastic "bounce" of a touchpad), an animation or a change of layout moves
// elements without one (D-050).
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

// What the outline shows. `locked`: selected, no longer following the mouse. `area`: a box drawn
// with a drag (a dashed outline), or the drag box while it is being drawn.
export type Outline = { element: Element | null; name: string | null; box: ScreenBox; area: boolean; locked: boolean } | null;
export type Point = { x: number; y: number };

export type PickerEvents = {
  onOutline(outline: Outline): void;
  // Where to show the "Comment on this" menu, or null to close it.
  onMenu(point: Point | null): void;
  // The reviewer chose to comment on the selection.
  onComment(picked: Picked): void;
  onPickingChange(picking: boolean): void;
  // Words were selected on the page (not while picking): where to show the chip, or null.
  onWords(words: PickedWords | null): void;
  // The page was frozen or let go.
  onFrozenChange(frozen: boolean): void;
};

// A letter typed into one of the page's own boxes stays the page's: F there types an F.
const typingOnPage = (event: Event) => {
  const inner = event.composedPath()[0];
  return inner instanceof Element && inner.closest("input, textarea, select, [contenteditable]:not([contenteditable=false])") !== null;
};
const FOCUS = new Set(["focusin", "focusout", "focus", "blur"]);
const PRESSES = new Set(["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "contextmenu", "auxclick", "touchstart", "touchend"]);
// A press that moves further than this draws an area; less is a click. Hands on a touchpad move
// a little while clicking.
const DRAG_START_PX = 6;

const round = (n: number) => Math.round(n * 100) / 100;
const screenBoxOf = (el: Element): ScreenBox => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};
// A part of an element (an area, some words), kept as its place inside the element so it moves
// with it when the page scrolls.
export const boxWithin = (element: Element, part: Rect | null): ScreenBox => {
  const r = screenBoxOf(element);
  return part ? { x: r.x + part.x, y: r.y + part.y, w: part.w, h: part.h } : r;
};
// Less than a tenth of a pixel apart is the same place.
const sameBox = (a: ScreenBox, b: ScreenBox) => Math.abs(a.x - b.x) < 0.1 && Math.abs(a.y - b.y) < 0.1 && Math.abs(a.w - b.w) < 0.1 && Math.abs(a.h - b.h) < 0.1;
const inside = (box: ScreenBox, p: Point) => p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h;

// Whether the focused element inside Pinpoint uses the keys itself.
const keysOwnedAt = (event: Event) => {
  const inner = event.composedPath()[0];
  return inner instanceof Element && inner.closest("textarea, input, select, [role=menu], [role=dialog], form") !== null;
};

export type Picker = {
  intercept(event: Event): boolean;
  start(): void;
  stop(): void;
  picking(): boolean;
  // Comment on the selection (the menu's "Comment on this").
  comment(): void;
  closeMenu(): void;
  // After the form closes: keep the selection (Cancel), or let go of it (sent).
  resume(keepSelection: boolean): void;
  pickWords(words: PickedWords): void;
  // Freeze the page, or let it go (D-186). Only while picking.
  freeze(on: boolean): void;
  frozen(): boolean;
  destroy(): void;
};

export function makePicker(win: Window, ours: (node: EventTarget | null) => boolean, events: PickerEvents): Picker {
  const doc = win.document;
  let picking = false;
  let paused = false; // the form is open: the outline stays, picking waits
  let current: Element | null = null; // under the outline
  let locked = false;
  let part: Rect | null = null; // a selected area, inside `current`
  const trail: Element[] = []; // where Arrow down goes back to, after Arrow up
  let drag: { x: number; y: number; box: ScreenBox | null } | null = null;
  let lastPoint: Point | null = null;
  let menuOpen = false;
  // An area ends on the mouse's release; the click the browser sends just after must not select
  // the element under the mouse instead.
  let swallowClick = false;
  let frame = 0; // the next frame's check of where the element is, or 0
  let letGo: (() => void) | null = null; // puts the page's bounce back
  let drawnAt: ScreenBox | null = null;
  const freezer = makeFreezer(win, ours);
  // On a frozen page, the elements the mouse passes through can be chosen too (a chart's tooltip).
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
  // Once a frame while an outline is drawn: redraw it if its element moved or went away.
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
  // Outline an element. `lock`: as a selection; `keepTrail`: Arrow up and down keep their way back.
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
  // Words: after a selection is made with the mouse or keyboard, outside picking.
  const onSelectionEnd = (event: Event) => {
    if (picking || ours(event.target)) return;
    // The browser finishes the selection after the release.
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
    // The area's place inside the element, so it can be found again wherever the element moves.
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

  // What a press selects: what the outline already shows, while it follows the mouse. The browser
  // gives a click a whole-pixel place but a pointer move an exact one, so asking the page again
  // can land just across the edge of a small element (an icon) from what was outlined.
  const underPress = (point: Point) => (!locked && current ? current : at(point.x, point.y));

  const onPress = (event: Event): boolean => {
    if (!PRESSES.has(event.type)) return false;
    if (ours(event.target)) return false;
    // Stopped and cancelled: the app never sees it, and the browser does not press the button.
    if (event.cancelable) event.preventDefault();
    if (paused) return true;
    const pointer = event as PointerEvent;
    const point = { x: pointer.clientX, y: pointer.clientY };
    if (event.type === "pointerdown") {
      if (menuOpen && pointer.button === 0) menu(null);
      // Any press may become an area, Shift or not (D-051): a drag does nothing else while picking.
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
      // On the selection: its menu. Elsewhere: select what is there, then its menu.
      if (!(locked && current && inside(boxWithin(current, part), point))) show(underPress(point), true);
      if (current) menu(point);
    }
    return true;
  };

  return {
    intercept(event) {
      // Keys pressed while the focus is on one of Pinpoint's own buttons still steer picking:
      // after a click on the toolbar the focus stays there, and the arrows did nothing (D-051).
      // Places that use the keys themselves keep them: the form, the menu, Help. Enter and Space
      // stay with the focused button, which they press.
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
