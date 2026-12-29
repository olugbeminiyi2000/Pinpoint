// @vitest-environment jsdom
// The board under the mouse wheel (D-168): a turn up or down slides it sideways from anywhere on
// it, except over cards that scroll on their own; a sideways turn is the browser's; a board that
// fits, or one already at its end, leaves the wheel to the page.
import { afterEach, describe, expect, it } from "vitest";
import { wheelSideways } from "../comments/use-wheel-sideways";

afterEach(() => document.body.replaceChildren());

// jsdom lays nothing out, so each box is given its sizes and its own scroll position.
function box(sizes: { scrollWidth?: number; clientWidth?: number; scrollHeight?: number; clientHeight?: number }, overflowY = "visible"): HTMLElement {
  const el = document.createElement("div");
  el.style.overflowY = overflowY;
  let left = 0;
  for (const [name, value] of Object.entries(sizes)) Object.defineProperty(el, name, { value, configurable: true });
  const most = (sizes.scrollWidth ?? 0) - (sizes.clientWidth ?? 0);
  Object.defineProperty(el, "scrollLeft", { get: () => left, set: (v: number) => (left = Math.max(0, Math.min(most, v))), configurable: true });
  return el;
}

function board() {
  const b = box({ scrollWidth: 1000, clientWidth: 600 });
  const head = document.createElement("h3");
  const cards = box({ scrollHeight: 900, clientHeight: 400 }, "auto");
  const card = document.createElement("li");
  cards.append(card);
  b.append(head, cards);
  document.body.append(b);
  return { b, head, cards, card };
}

describe("the board under the mouse wheel", () => {
  it("slides sideways from anywhere outside cards that scroll", () => {
    const { b, head } = board();
    expect(wheelSideways(b, head, 0, 120)).toBe(true);
    expect(b.scrollLeft).toBe(120);
    expect(wheelSideways(b, head, 0, -50)).toBe(true);
    expect(b.scrollLeft).toBe(70);
  });

  it("slides over a box whose content is taller but which does not scroll itself", () => {
    const { b, head } = board();
    const column = box({ scrollHeight: 900, clientHeight: 400 });
    b.append(column);
    column.append(head);
    expect(wheelSideways(b, head, 0, 120)).toBe(true);
  });

  it("keeps scrolling a column's cards when they scroll on their own", () => {
    const { b, card } = board();
    expect(wheelSideways(b, card, 0, 120)).toBe(false);
    expect(b.scrollLeft).toBe(0);
  });

  it("slides over cards that all fit in their column", () => {
    const { b, cards, card } = board();
    Object.defineProperty(cards, "scrollHeight", { value: 300 });
    expect(wheelSideways(b, card, 0, 120)).toBe(true);
  });

  it("leaves a sideways turn, a board that fits and a board at its end to the browser", () => {
    const { b, head } = board();
    expect(wheelSideways(b, head, 80, 20)).toBe(false);
    expect(wheelSideways(b, head, 0, 0)).toBe(false);
    b.scrollLeft = 400;
    expect(wheelSideways(b, head, 0, 120)).toBe(false);
    Object.defineProperty(b, "scrollWidth", { value: 600 });
    b.scrollLeft = 0;
    expect(wheelSideways(b, head, 0, 120)).toBe(false);
  });
});
