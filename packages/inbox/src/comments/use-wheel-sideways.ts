// The board moves sideways under the mouse wheel (D-168): wherever the pointer is on it, a wheel
// turned up or down slides the columns left or right, so nobody has to reach for the bar at the
// bottom. Over a column's cards that scroll on their own, the wheel keeps scrolling the cards. A
// sideways wheel or trackpad swipe, or Shift with the wheel, is left to the browser, which already
// moves the board. At the board's end the wheel goes on to whatever is around it.
import { useEffect, type RefObject } from "react";

// A wheel step in lines (some mice on Windows) is about this many pixels.
const LINE = 16;

// Whether this wheel turn moved the board: false leaves it to the browser.
export function wheelSideways(board: HTMLElement, from: Element | null, dx: number, dy: number): boolean {
  if (dy === 0 || Math.abs(dx) >= Math.abs(dy)) return false;
  if (board.scrollWidth <= board.clientWidth) return false;
  for (let el = from; el && el !== board; el = el.parentElement) {
    const y = getComputedStyle(el).overflowY;
    if ((y === "auto" || y === "scroll") && el.scrollHeight > el.clientHeight) return false;
  }
  const before = board.scrollLeft;
  board.scrollLeft += dy;
  return board.scrollLeft !== before;
}

export function useWheelSideways(board: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = board.current;
    if (!el) return;
    // Not passive, so a turn that moved the board does not also scroll the page.
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.shiftKey) return;
      const step = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE : 1;
      if (wheelSideways(el, event.target instanceof Element ? event.target : null, event.deltaX * step, event.deltaY * step)) event.preventDefault();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [board]);
}
