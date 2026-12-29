// Where each pin goes (6.6, D-157): its part of the page found again once for all the pins (A9),
// again a moment after the page changes (an app redraws, a list loads), and its box read again on
// every scroll and resize, so the pin moves with the part. A part found but with nothing to see (in
// a closed menu or tab), a part whose code draws nothing on the page now (a closed tooltip or panel)
// and a part not found go to the panel's "Could not place", each with its own words (D-187).
import type { Pin } from "@pinpointjs/shared";
import { useEffect, useMemo, useState } from "preact/hooks";
import { findElement, notDrawn, shown, tablePage, type Found } from "./find-element";

export const FIND_AGAIN_MS = 300;

export type Place = Found | "hidden" | "absent" | "lost";

export function placeAll(pins: readonly Pin[], doc: Document, ours: (node: EventTarget | null) => boolean): Map<string, Place> {
  const table = tablePage(doc, ours);
  const places = new Map<string, Place>();
  for (const pin of pins) {
    const found = findElement(pin.anchor, table, doc, ours);
    places.set(pin.number, found ? (shown(found.element) ? found : "hidden") : notDrawn(pin.anchor, table) ? "absent" : "lost");
  }
  return places;
}

// `frame` changes whenever the pins' boxes should be read again.
export function usePlaces(pins: readonly Pin[] | null, win: Window, ours: (node: EventTarget | null) => boolean): { places: Map<string, Place>; frame: number } {
  const [changed, setChanged] = useState(0);
  const [frame, setFrame] = useState(0);
  const places = useMemo(() => (pins ? placeAll(pins, win.document, ours) : new Map<string, Place>()), [pins, changed, win, ours]);

  useEffect(() => {
    if (!pins || pins.length === 0) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let drawing = 0;
    // Pinpoint's own changes (its pins, its panel) are not the page changing.
    const observer = new MutationObserver((records) => {
      if (records.every((r) => ours(r.target))) return;
      clearTimeout(timer);
      timer = setTimeout(() => setChanged((n) => n + 1), FIND_AGAIN_MS);
    });
    observer.observe(win.document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style", "hidden", "open", "data-pp", "data-pp-at"], characterData: true });
    const move = () => {
      if (drawing) return;
      drawing = requestAnimationFrame(() => {
        drawing = 0;
        setFrame((n) => n + 1);
      });
    };
    win.addEventListener("scroll", move, { capture: true, passive: true });
    win.addEventListener("resize", move);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
      if (drawing) cancelAnimationFrame(drawing);
      win.removeEventListener("scroll", move, { capture: true });
      win.removeEventListener("resize", move);
    };
  }, [pins, win, ours]);

  return { places, frame };
}
