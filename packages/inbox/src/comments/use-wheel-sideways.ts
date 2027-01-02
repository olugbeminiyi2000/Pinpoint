import { useEffect, type RefObject } from "react";

const LINE = 16;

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
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.shiftKey) return;
      const step = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE : 1;
      if (wheelSideways(el, event.target instanceof Element ? event.target : null, event.deltaX * step, event.deltaY * step)) event.preventDefault();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [board]);
}
