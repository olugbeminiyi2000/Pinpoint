// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { anchorOf, cssPath, roleOf } from "../anchor";
import { plainName, textOf } from "../plain-name";
import { createContext, createElement as h } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { holdsArea, idOf, indexAmongSame, stampedChildren, stampedHolding, stampedNeighbour, stampedParent } from "../stamped";
import { placeLabel } from "../../ui/pick-overlay";
import { wordsFromSelection } from "../words";
import { formPlace } from "../../ui/comment-form";

const page = (html: string) => {
  document.body.innerHTML = html;
};
afterEach(() => {
  document.body.innerHTML = "";
});
const $ = (selector: string) => document.querySelector(selector)!;

describe("plain names (design.md 6.4)", () => {
  it("uses a button's own name, said with its kind", () => {
    page(`<button data-pp="a:1:1">Save budget</button>`);
    expect(plainName($("button"))).toBe("Button: Save budget");
  });
  it("prefers aria-label to the text", () => {
    page(`<button aria-label="Close" data-pp="a:1:1">x</button>`);
    expect(plainName($("button"))).toBe("Button: Close");
  });
  it("names a box drawn as a card by the heading inside it", () => {
    page(`<div style="border: 1px solid #ddd" data-pp="a:1:1"><h3>Sales this month</h3><p>$12,480</p></div>`);
    expect(plainName($("div"))).toBe("Card: Sales this month");
  });
  it("names a plain box around a page by its heading as a section, not a card (D-049)", () => {
    page(`<div data-pp="a:1:1"><h1>Dashboard</h1><div><p>$12,480</p></div></div>`);
    expect(plainName($("div"))).toBe("Section: Dashboard");
  });
  it("names a library menu item, which carries only the place it was used", () => {
    page(`<div role="menu"><div role="menuitem" data-pp-at="src/menu.tsx:25:12">Shop settings</div></div>`);
    expect(plainName($("[role=menuitem]"))).toBe("Menu item: Shop settings");
  });
  it("falls back to the visible text, cut to 40 characters", () => {
    page(`<p data-pp="a:1:1">${"word ".repeat(20)}</p>`);
    const name = plainName($("p"));
    expect(name.startsWith("Text: word word")).toBe(true);
    expect(name.length).toBeLessThanOrEqual("Text: ".length + 40);
  });
  it("never shows a tag or class name", () => {
    page(`<div class="grid-cols-3" data-pp="a:1:1"></div>`);
    expect(plainName($("div"))).toBe("Area");
  });
  it("keeps a space between the words of separate elements", () => {
    page(`<button data-pp="a:1:1"><span>AM</span><span><span>Alex Morgan</span><span>Shop manager</span></span></button><p data-pp="b:1:1">Sav<b>e</b> 1<sup>st</sup></p>`);
    expect(textOf($("button"))).toBe("AM Alex Morgan Shop manager");
    expect(textOf($("p"))).toBe("Save 1st");
  });
  it("names a library menu by the button that opens it", () => {
    page(`<button id="t"><span>AM</span><span>Alex Morgan</span></button><div role="menu" aria-labelledby="t" data-pp-at="m:1:1"><div role="menuitem">Sign out</div></div>`);
    expect(plainName($("[role=menu]"))).toBe("Menu: AM Alex Morgan");
  });
  it("names a library's wrapper by what it wraps, never by the component's name (D-069)", () => {
    const CompositeList = ({ children }: { children?: unknown }) => children as never;
    const MenuPositioner = (props: Record<string, unknown>) =>
      h(CompositeList, null, h("div", { "data-pp-at": props["data-pp-at"] }, h("div", null, h("div", { role: "menu", "aria-label": "Your account" }, h("div", { role: "menuitem" }, "Sign out")))));
    const App = () => h("section", null, h(MenuPositioner, { "data-pp-at": "menu.tsx:20:8" }));
    const root = document.createElement("div");
    document.body.append(root);
    flushSync(() => createRoot(root).render(h(App)));
    expect(plainName($("[data-pp-at]"))).toBe("Menu: Your account");
  });
  it("names a box by what can be seen in it, never by the file it is written in (D-069)", () => {
    function SegmentViewNode({ children }: { children?: unknown }) {
      return children as never;
    }
    const root = document.createElement("div");
    document.body.append(root);
    const card = (boxShadow: string) => h("div", { "data-pp": "src/dashboard/components/figure-card.tsx:16:4", style: { boxShadow } }, h("p", null, "Revenue"), h("p", null, "$21,200"));
    const react = createRoot(root);
    flushSync(() => react.render(h(SegmentViewNode, null, card("0 1px 3px rgba(0, 0, 0, 0.2)"))));
    expect(plainName($("[data-pp]"))).toBe("Card: Revenue $21,200");
    flushSync(() => react.render(h(SegmentViewNode, null, card(""))));
    expect(plainName($("[data-pp]"))).toBe("Area: Revenue $21,200");
  });
  it("looks past the hidden helpers beside a menu, but not past a second thing to see", () => {
    page(`<div id="w" data-pp-at="m:1:1"><span aria-hidden="true" tabindex="0"></span><div role="menu" aria-label="Your account"><div role="menuitem">Sign out</div></div><span hidden></span></div>` +
      `<div id="two" data-pp-at="n:1:1"><div role="menu" aria-label="Your account"></div><p>Signed in as Alex</p></div>`);
    expect(plainName($("#w"))).toBe("Menu: Your account");
    expect(plainName($("#two"))).toBe("Area: Signed in as Alex");
  });
  it("takes no name from React's tree for the app's own elements", () => {
    function InnerLayoutRouter({ children }: { children?: unknown }) {
      return children as never;
    }
    const root = document.createElement("div");
    document.body.append(root);
    flushSync(() => createRoot(root).render(h(InnerLayoutRouter, null, h("div", { "data-pp": "k3x9m2pq7" }))));
    expect(plainName($("[data-pp]"))).toBe("Area");
  });
  it("calls a small picture an icon, whatever the code calls it, and a big one a chart", () => {
    page(`<span data-pp="a:1:1"><svg class="lucide-chevron-down" data-pp-at="i:1:1"></svg></span><svg id="big" data-pp="c:1:1"></svg>`);
    const sized = (element: Element, width: number, height: number) => {
      element.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, width, height, right: width, bottom: height, toJSON: () => ({}) }) as DOMRect;
    };
    sized($("span svg"), 16, 16);
    sized($("#big"), 400, 200);
    expect(plainName($("span svg"))).toBe("Icon");
    expect(plainName($("span"))).toBe("Icon");
    expect(plainName($("#big"))).toBe("Chart");
  });
  it("says what a part of the page is in everyday words", () => {
    page(`<header data-pp="a:1:1"></header><aside data-pp="b:1:1"></aside><hr data-pp="c:1:1"><div role="radiogroup" data-pp="d:1:1"></div><div aria-label="Sales by month" data-pp="e:1:1"></div><input type="search" placeholder="Search orders" data-pp="f:1:1">`);
    expect(["header", "aside", "hr", "[role=radiogroup]", "[aria-label]", "input"].map((q) => plainName($(q)))).toEqual(["Header", "Side panel", "Divider", "Choices", "Sales by month", "Search box: Search orders"]);
  });
  it("names a control inside its label by the label's own words, not the control's", () => {
    page(`<label>Category<select data-pp="s:1:1"><option>Choose a category</option><option>Kitchen</option></select></label>`);
    expect(plainName($("[data-pp]"))).toBe("Drop-down: Category");
  });
  it("skips a React context when naming by component", () => {
    const Shared = createContext(0);
    (Shared as { displayName?: string }).displayName = "CompositeListContext";
    const root = document.createElement("div");
    document.body.append(root);
    flushSync(() => createRoot(root).render(h(Shared.Provider, { value: 1 }, h("div", { "data-pp-at": "x:1:1" }))));
    expect(plainName($("[data-pp-at]"))).toBe("Area");
  });
});

describe("the anchor's clues (design.md 7.2)", () => {
  it("writes a path of tags and places, without ids or classes", () => {
    page(`<main><section></section><section id="x" class="y"><p>a</p><p>b</p></section></main>`);
    expect(cssPath($("section:nth-of-type(2) p:nth-of-type(2)"))).toBe("main > section:nth-of-type(2) > p:nth-of-type(2)");
  });
  it("counts which one among elements with the same id", () => {
    page(`<ul><li data-pp="r:1:1">a</li><li data-pp="r:1:1">b</li><li data-pp="r:1:1">c</li></ul>`);
    expect(indexAmongSame(document.querySelectorAll("li")[2]!)).toBe(2);
  });
  it("finds the stamped element holding another", () => {
    page(`<div data-pp="card:1:1"><span><b data-pp="num:2:2">1</b></span></div>`);
    expect(stampedParent($("b"))?.getAttribute("data-pp")).toBe("card:1:1");
  });
  it("knows the implicit roles", () => {
    page(`<a href="#">x</a><h2>y</h2>`);
    expect(roleOf($("a"))).toBe("link");
    expect(roleOf($("h2"))).toBe("heading");
  });
});

describe("words (design.md 7.3)", () => {
  it("saves the exact words and up to 32 characters around them, inside the stamped element", () => {
    page(`<p data-pp="p:1:1">Monthly turnover fell this month because the price of tea rose sharply.</p>`);
    const text = $("p").firstChild!;
    const range = document.createRange();
    const at = text.textContent!.indexOf("price");
    range.setStart(text, at);
    range.setEnd(text, at + "price of tea".length);
    range.getBoundingClientRect = () => new DOMRect(0, 0, 10, 10);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    const picked = wordsFromSelection(selection)!;
    expect(picked.element).toBe($("p"));
    expect(picked.words.exact).toBe("price of tea");
    expect(picked.words.prefix).toBe("ver fell this month because the ");
    expect(picked.words.prefix.length).toBe(32);
    expect(picked.words.suffix).toBe(" rose sharply.");
  });
  it("ignores an empty selection", () => {
    window.getSelection()!.removeAllRanges();
    expect(wordsFromSelection(window.getSelection())).toBeNull();
  });
});

describe("where the form opens (design.md 6.5)", () => {
  const overlaps = (box: { x: number; y: number; w: number; h: number }, place: { left: number; top: number }) =>
    place.left < box.x + box.w && box.x < place.left + 340 && place.top < box.y + box.h && box.y < place.top + 330;
  it("beside the element when there is room", () => {
    const box = { x: 100, y: 100, w: 200, h: 40 };
    const place = formPlace(box, 1280, 800);
    expect(place.left).toBe(312);
    expect(overlaps(box, place)).toBe(false);
  });
  it("to the left of an element at the right edge", () => {
    const box = { x: 1000, y: 100, w: 260, h: 40 };
    expect(formPlace(box, 1280, 800).left).toBe(1000 - 12 - 372);
  });
  it("below a full-width element, and always on the screen", () => {
    const box = { x: 0, y: 50, w: 1280, h: 60 };
    const place = formPlace(box, 1280, 800);
    expect(overlaps(box, place)).toBe(false);
    expect(place.top + 330).toBeLessThanOrEqual(800);
  });
});

// jsdom draws nothing: every box is 0 by 0. These give the elements a box on the screen.
const giveBox = (el: Element, box = { x: 0, y: 0, w: 10, h: 10 }) => {
  el.getBoundingClientRect = () => ({ x: box.x, y: box.y, left: box.x, top: box.y, width: box.w, height: box.h, right: box.x + box.w, bottom: box.y + box.h, toJSON() {} }) as DOMRect;
};
const giveBoxes = () => document.querySelectorAll("[data-pp],[data-pp-at]").forEach((el) => giveBox(el));

describe("a dragged area's element (D-058)", () => {
  // The Orders page: the page's main box, the table's card, a row, a cell in it.
  const orders = () => {
    page(`<main data-pp="main"><div data-pp="card"><table><tbody><tr data-pp="row"><td data-pp="cell">Dev Raman</td></tr></tbody></table></div></main>`);
    giveBox($("[data-pp=main]"), { x: 0, y: 0, w: 1200, h: 800 });
    giveBox($("[data-pp=card]"), { x: 250, y: 150, w: 1000, h: 500 });
    giveBox($("[data-pp=row]"), { x: 260, y: 200, w: 980, h: 40 });
    giveBox($("[data-pp=cell]"), { x: 400, y: 200, w: 180, h: 40 });
    // Everything under a point, innermost first, as the browser lists it.
    document.elementsFromPoint = () => ["cell", "row", "card", "main"].map((id) => $(`[data-pp=${id}]`));
  };
  it("is the row when a drag around it runs a few pixels past its ends", () => {
    orders();
    // 7 pixels past the row's left end, 10 past its right, 2 above and below: as dragged by hand.
    expect(idOf(stampedHolding(document, { x: 253, y: 198, w: 997, h: 44 }, () => false)!)).toBe("row");
  });
  it("allows a thin line's few pixels, but no more than a slip of the hand on a wide area", () => {
    const line = { left: 100, top: 100, right: 300, bottom: 120 }; // a 20-pixel line of text
    expect(holdsArea(line, { x: 97, y: 97, w: 206, h: 26 })).toBe(true); // 3 over on each side
    expect(holdsArea(line, { x: 90, y: 90, w: 220, h: 40 })).toBe(false); // 10 over: a bigger thing
    const card = { left: 0, top: 0, right: 1000, bottom: 500 };
    expect(holdsArea(card, { x: -10, y: 0, w: 1010, h: 500 })).toBe(true);
    expect(holdsArea(card, { x: -40, y: 0, w: 1040, h: 500 })).toBe(false); // 40 over, even on a wide area
  });
  it("is not a small part the area only touches, but what holds most of it", () => {
    orders();
    expect(holdsArea($("[data-pp=cell]").getBoundingClientRect(), { x: 253, y: 198, w: 997, h: 44 })).toBe(false);
    // Two rows' height: the row holds under half of it, so the card is the element.
    expect(idOf(stampedHolding(document, { x: 262, y: 200, w: 970, h: 90 }, () => false)!)).toBe("card");
  });
  it("saves the element's words spaced, as the label reads them", () => {
    page(`<section data-pp="s"><h1>Orders</h1><p>Every order placed in the shop.</p><span>All</span><span>137</span></section>`);
    expect(anchorOf($("section"), window).text).toBe("Orders Every order placed in the shop. All 137");
  });
});

describe("moving with the arrows (D-049)", () => {
  it("reads the id of an app element and of a library element", () => {
    page(`<i data-pp="a.tsx:1:1"></i><b data-pp-at="b.tsx:2:2"></b>`);
    expect(idOf($("i"))).toBe("a.tsx:1:1");
    expect(idOf($("b"))).toBe("b.tsx:2:2");
  });
  it("counts library elements as stamped, so a menu item's holder is the menu", () => {
    page(`<div data-pp-at="menu:1:1"><span><div data-pp-at="item:2:2">a</div></span></div>`);
    expect(idOf(stampedParent($("[data-pp-at='item:2:2']"))!)).toBe("menu:1:1");
  });
  it("goes down only one step, to the stamped elements directly inside, leaving out hidden ones", () => {
    page(`<div data-pp="card"><p data-pp="a"><b data-pp="deep">x</b></p><p data-pp="hidden"></p><span><p data-pp="b"></p></span></div>`);
    giveBoxes();
    giveBox($("[data-pp=hidden]"), { x: 0, y: 0, w: 0, h: 0 });
    expect(stampedChildren($("[data-pp=card]")).map(idOf)).toEqual(["a", "b"]);
  });
  it("goes left and right among elements with the same holder, and stops at the ends", () => {
    page(`<div data-pp="row"><p data-pp="a"></p><p data-pp="b"><i data-pp="in-b"></i></p><p data-pp="c"></p></div><div data-pp="other"></div>`);
    giveBoxes();
    expect(idOf(stampedNeighbour($("[data-pp=b]"), 1)!)).toBe("c");
    expect(idOf(stampedNeighbour($("[data-pp=b]"), -1)!)).toBe("a");
    expect(stampedNeighbour($("[data-pp=c]"), 1)).toBeNull();
    // At the top: among the elements held by nothing.
    expect(idOf(stampedNeighbour($("[data-pp=row]"), 1)!)).toBe("other");
  });
});

describe("where the label goes (D-049)", () => {
  const size = { w: 200, h: 40 };
  it("goes above the box when there is room", () => {
    expect(placeLabel({ x: 100, y: 300, w: 50, h: 50 }, size, 1000, 800)).toEqual({ left: 100, top: 256 });
  });
  it("goes beneath the box when there is no room above it", () => {
    expect(placeLabel({ x: 100, y: 10, w: 50, h: 50 }, size, 1000, 800)).toEqual({ left: 100, top: 64 });
  });
  it("goes inside the top of a box that fills the screen", () => {
    expect(placeLabel({ x: 0, y: 0, w: 1000, h: 800 }, size, 1000, 800)).toEqual({ left: 4, top: 4 });
  });
  it("stays on the screen at the right edge", () => {
    expect(placeLabel({ x: 950, y: 300, w: 40, h: 40 }, size, 1000, 800).left).toBe(796);
  });
});
