// @vitest-environment jsdom
// Finding a comment's part of the page again (design.md 8.1, 8.2, D-157): by its id, by the places
// it was used at when the id is gone, by its CSS path, by its text, in that order; sure only when
// one part is clearly it.
import type { Anchor, Pin } from "@pinpointjs/shared";
import { exampleAnchor } from "@pinpointjs/shared/testing";
import { afterEach, describe, expect, it } from "vitest";
import { closeText, editDistance, fileOf, findElement, scoreOf, tablePage } from "../find-element";
import { placeAll } from "../use-places";

const notOurs = () => false;

// jsdom draws nothing: each element is given the box it would have on the screen.
function box(element: Element, x: number, y: number, w: number, h: number) {
  element.getBoundingClientRect = () => ({ left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, x, y, toJSON: () => ({}) }) as DOMRect;
}

// React's own tree on an element: the places it was used at, innermost first (4.4).
function usedAt(element: Element, ...places: string[]) {
  let fiber: { memoizedProps: unknown; return: unknown } | null = null;
  for (const place of [...places].reverse()) fiber = { memoizedProps: { "data-pp-at": place }, return: fiber };
  Object.assign(element, { "__reactFiber$test": { memoizedProps: {}, return: fiber } });
}

function page(html: string) {
  document.body.innerHTML = html;
  for (const element of document.querySelectorAll("*")) box(element, 0, 0, 100, 20);
}
const el = (selector: string) => document.querySelector(selector)!;
const find = (anchor: Anchor) => findElement(anchor, tablePage(document, notOurs), document, notOurs);

afterEach(() => {
  document.body.innerHTML = "";
});

describe("finding a comment's part again", () => {
  it("takes the one element with its id, for sure", () => {
    page(`<main><p data-pp="src/card.tsx:4:2" id="it">$12,480</p><p data-pp="src/other.tsx:1:1">Other</p></main>`);
    expect(find(exampleAnchor({ pp_id: "src/card.tsx:4:2" }))).toEqual({ element: el("#it"), sure: true, by: "id" });
  });

  it("scores several with its id: the same place among them and the same text win", () => {
    page(`<ul><li data-pp="row" id="a">$9,000</li><li data-pp="row" id="b">$12,480</li><li data-pp="row" id="c">$3</li></ul>`);
    box(el("#b"), 320, 180, 96, 28);
    expect(find(exampleAnchor({ pp_id: "row", index: 1, text: "$12,480" }))).toEqual({ element: el("#b"), sure: true, by: "id" });
  });

  it("is not sure when several score alike", () => {
    page(`<ul><li data-pp="row" id="a">Same</li><li data-pp="row" id="b">Same</li></ul>`);
    const found = find(exampleAnchor({ pp_id: "row", index: 5, text: "Same", rect: { x: 0, y: 0, w: 100, h: 20 } }));
    expect(found?.sure).toBe(false);
    expect(found?.by).toBe("id");
  });

  it("is not sure of a part that leads clearly but scores under 50", () => {
    page(`<ul><li data-pp="row" id="a">Other</li><li data-pp="row" id="b">$12,480</li></ul>`);
    const found = find(exampleAnchor({ pp_id: "row", index: 5, text: "$12,480", rect: { x: 5000, y: 5000, w: 500, h: 500 } }));
    expect(found).toEqual({ element: el("#b"), sure: false, by: "id" }); // 30 against 0
  });

  it("among parts sharing the whole chain, scores them all and leaves out one holding another", () => {
    page(`<section data-pp="new-section" id="outer"><div data-pp="new-card" id="card">$12,480</div><div data-pp="new-card" id="twin">x</div></section>`);
    for (const id of ["#outer", "#card", "#twin"]) usedAt(el(id), "src/dashboard/components/sales-figures.tsx:22:8", "src/app/page.tsx:9:4");
    expect(find(exampleAnchor({ pp_id: "gone", index: 0 }))).toEqual({ element: el("#card"), sure: true, by: "chain" });
  });

  it("follows the places it was used at when its id is gone, choosing the innermost that shares the most", () => {
    page(`<section data-pp="new-section" id="outer"><div data-pp="new-card" id="card">$12,480</div><div data-pp="new-other" id="other">x</div></section>`);
    usedAt(el("#outer"), "src/app/page.tsx:9:4");
    usedAt(el("#card"), "src/dashboard/components/sales-figures.tsx:22:8", "src/app/page.tsx:9:4");
    usedAt(el("#other"), "src/somewhere.tsx:1:1", "src/app/page.tsx:9:4");
    const found = find(exampleAnchor({ pp_id: "gone" }));
    expect(found?.element).toBe(el("#card"));
    expect(found?.by).toBe("chain");
  });

  it("falls back to the CSS path, then the text, never sure of either", () => {
    page(`<main><section><div><div></div><div><p id="by-path">$12,480.</p></div></div></section></main>`);
    expect(find(exampleAnchor({ pp_id: "gone", usage_chain: [] }))).toEqual({ element: el("#by-path"), sure: false, by: "path" });
    // Something else at that path now: not taken (D-187).
    page(`<main><section><div><div></div><div><p id="by-path">changed words</p></div></div></section></main>`);
    expect(find(exampleAnchor({ pp_id: "gone", usage_chain: [] }))).toBeNull();
    page(`<main><div data-pp="moved" id="holder"><span data-pp="moved-inner" id="said">$12,480</span></div></main>`);
    expect(find(exampleAnchor({ pp_id: "gone", usage_chain: [] }))).toEqual({ element: el("#said"), sure: false, by: "text" });
  });

  it("finds nothing when no clue is left, and never one of Pinpoint's own", () => {
    page(`<main><p data-pp="other">Nothing alike</p></main>`);
    expect(find(exampleAnchor({ pp_id: "gone", usage_chain: [] }))).toBeNull();
    page(`<div data-pp="src/card.tsx:4:2" id="ours">$12,480</div>`);
    const ours = (node: EventTarget | null) => node === el("#ours");
    expect(findElement(exampleAnchor({ pp_id: "src/card.tsx:4:2", usage_chain: [] }), tablePage(document, ours), document, ours)).toBeNull();
  });

  it("does not stop on a CSS path the browser cannot read", () => {
    page(`<main><p data-pp="x">$12,480</p></main>`);
    expect(find(exampleAnchor({ pp_id: "gone", usage_chain: [], css_path: "main > p:nth-of-type(" }))?.by).toBe("text");
  });
});

// What M5 found on the real app (T-18 to T-20, D-187): once the code changed, ids moved and pins went to
// wrong parts. A dev id is the file, line and column; a build id the file's code and tag number.
describe("after the code changed (D-187)", () => {
  it("does not take an id that now names another part: the part is found again in its own file", () => {
    // Lines above went away: the old id now names the box below, and the section moved up.
    page(`<main><section data-pp="src/stock/stock-page.tsx:99:8" aria-label="Stock levels" id="prices">Teapots 101</section><div data-pp="src/stock/stock-page.tsx:104:8" id="below">All 35 Search the stock</div></main>`);
    const found = find(exampleAnchor({ pp_id: "src/stock/stock-page.tsx:104:8", index: 0, rect: { x: 0, y: 0, w: 100, h: 20 }, text: "Teapots 101", accessible_name: "Stock levels", usage_chain: ["src/app/stock/page.tsx:17:6"] }));
    expect(found).toEqual({ element: el("#prices"), sure: true, by: "file" });
  });
  it("finds a moved row of a list by its words and its place among the rows, not the smallest part on the page", () => {
    page(`<main><a data-pp="src/stock/crumbs.tsx:4:2" id="back">Back</a><ul><li data-pp="src/stock/stock-page.tsx:228:4" id="first">29-Dec-26 Teapots: no new count</li><li data-pp="src/stock/stock-page.tsx:228:4" id="second">29-Dec-26 Mugs: no new count</li></ul></main>`);
    for (const id of ["#back", "#first", "#second"]) usedAt(el(id), "src/app/stock/page.tsx:17:6");
    box(el("#second"), 0, 60, 100, 20);
    const found = find(exampleAnchor({ pp_id: "src/stock/stock-page.tsx:233:4", index: 0, text: "29-Dec-26 Teapots: no new count", rect: { x: 0, y: 0, w: 100, h: 20 }, usage_chain: ["src/app/stock/page.tsx:17:6"] }));
    expect(found).toEqual({ element: el("#first"), sure: true, by: "file" });
  });
  it("places a part nowhere when nothing of its file is on the page (a closed tooltip)", () => {
    page(`<main><a data-pp="src/brand.tsx:3:2" id="logo">Fernleaf</a><a data-pp="src/sales/card.tsx:9:4">Open Sales Report</a></main>`);
    usedAt(el("#logo"), "src/components/providers.tsx:56:12");
    const anchor = exampleAnchor({ pp_id: "src/components/title-tooltips.tsx:192:4", text: "Open Sales Report", usage_chain: ["src/components/providers.tsx:56:12"], css_path: "a:nth-of-type(1)" });
    expect(find(anchor)).toBeNull();
  });
  it("still takes the same id when the words changed a little", () => {
    page(`<section data-pp="src/overview/data-dates.tsx:99:4" id="strip">Data as of Production 4 Dec Ledger Oct 2026</section>`);
    expect(find(exampleAnchor({ pp_id: "src/overview/data-dates.tsx:99:4", text: "Data up to Production 4 Dec Ledger Oct 2026" }))).toEqual({ element: el("#strip"), sure: true, by: "id" });
  });
  it("passes over rows that kept its id but none of its words, to the part in its file that has them", () => {
    page(`<ul><li data-pp="src/list.tsx:9:4">Gas</li><li data-pp="src/list.tsx:9:4">Plates</li></ul><p data-pp="src/list.tsx:3:2" id="mugs">Mugs 30,740</p>`);
    expect(find(exampleAnchor({ pp_id: "src/list.tsx:9:4", text: "Mugs 30,740" }))?.element).toBe(el("#mugs"));
  });
  it("in its file, takes only what agrees with it, and the innermost of a holder and what it holds", () => {
    // Nothing of its file says its words: on to its words elsewhere, not the file's other part.
    page(`<main><p data-pp="src/card.tsx:2:2" id="other">Something else</p><p data-pp="src/moved.tsx:5:2" id="said">$12,480</p></main>`);
    expect(find(exampleAnchor({ pp_id: "src/card.tsx:9:2", usage_chain: [] }))).toEqual({ element: el("#said"), sure: false, by: "text" });
    page(`<div data-pp="src/card.tsx:2:2" id="holder"><p data-pp="src/card.tsx:3:4" id="inner">$12,480</p></div>`);
    expect(find(exampleAnchor({ pp_id: "src/card.tsx:9:2", usage_chain: [] }))?.element).toBe(el("#inner"));
  });
  it("does not take a part that only shares where it was used, without its words", () => {
    page(`<main><a data-pp="back" id="back">Back</a></main>`);
    usedAt(el("#back"), "src/app/stock/page.tsx:17:6");
    expect(find(exampleAnchor({ pp_id: "gone", usage_chain: ["src/app/stock/page.tsx:17:6"], css_path: "" }))).toBeNull();
  });
  it("agrees by the accessible name when the words changed, and takes any part saved with neither", () => {
    page(`<section data-pp="src/stock.tsx:4:2" aria-label="Stock levels" id="prices">Teapots 99</section>`);
    expect(find(exampleAnchor({ pp_id: "src/stock.tsx:4:2", text: "Teapots 101", accessible_name: "Stock levels" }))?.element).toBe(el("#prices"));
    page(`<span data-pp="src/icon.tsx:4:2" id="icon"></span>`);
    expect(find(exampleAnchor({ pp_id: "src/icon.tsx:4:2", text: null, accessible_name: null }))).toEqual({ element: el("#icon"), sure: true, by: "id" });
  });
  it("knows the file of a dev id and of a build id, and of nothing else", () => {
    expect(fileOf("src/app/t/[account]/(app)/page.tsx:6:9")).toBe("src/app/t/[account]/(app)/page.tsx");
    expect(fileOf("h2k8w1q04")).toBe("h2k8w1q0");
    expect(fileOf("gone")).toBeNull();
  });
});

describe("the score of a candidate (8.2)", () => {
  it("gives 30 for its place, 30 for its text, 15 for its name, up to 15 for being near and 10 for its size", () => {
    page(`<button data-pp="b" aria-label="Save order">$12,480</button>`);
    box(el("button"), 320, 180, 96, 28);
    const anchor = exampleAnchor({ index: 0, text: "$12,480", accessible_name: "Save order", rect: { x: 320, y: 180, w: 96, h: 28 } });
    expect(scoreOf(el("button"), anchor, 0, window)).toBe(100);
    expect(scoreOf(el("button"), anchor, 1, window)).toBe(70);
    box(el("button"), 720, 180, 300, 28);
    expect(scoreOf(el("button"), anchor, 0, window)).toBe(75);
    // The same size within a fifth either way.
    box(el("button"), 320, 180, 110, 28);
    expect(scoreOf(el("button"), anchor, 0, window)).toBe(100);
    box(el("button"), 320, 180, 130, 28);
    expect(scoreOf(el("button"), anchor, 0, window)).toBe(90);
  });

  it("counts text a typo away as the same, and different text as not", () => {
    expect(closeText("Revenue after refunds", "Revenue after refund")).toBe(true);
    expect(closeText("Revenue", "Shipping")).toBe(false);
    expect(closeText("abc", "abd")).toBe(false);
    expect(editDistance("kitten", "sitting", 5)).toBe(3);
    expect(editDistance("kitten", "sitting", 2)).toBe(3);
  });
});

describe("placing every pin", () => {
  const pinOf = (number: string, anchor: Anchor) => ({ number, anchor }) as Pin;
  it("places those found and shown, and marks the hidden and the lost", () => {
    page(`<p data-pp="shown" id="s">$12,480</p><p data-pp="hidden" id="h">Hidden</p>`);
    box(el("#h"), 0, 0, 0, 0);
    const places = placeAll([pinOf("S-1", exampleAnchor({ pp_id: "shown" })), pinOf("S-2", exampleAnchor({ pp_id: "hidden", text: "Hidden" })), pinOf("S-3", exampleAnchor({ pp_id: "gone", usage_chain: [], text: "None" }))], document, notOurs);
    expect(places.get("S-1")).toEqual({ element: el("#s"), sure: true, by: "id" });
    expect(places.get("S-2")).toBe("hidden");
    expect(places.get("S-3")).toBe("lost");
  });
  it("says a part is not showing now when nothing of its file is on the page, apart from one that changed beyond finding (D-187)", () => {
    page(`<p data-pp="src/stock.tsx:4:2">Other words</p>`);
    const places = placeAll([pinOf("S-1", exampleAnchor({ pp_id: "src/tooltip.tsx:9:4", text: "Open Sales Report" })), pinOf("S-2", exampleAnchor({ pp_id: "src/stock.tsx:8:2", usage_chain: [], text: "Gone words" }))], document, notOurs);
    expect(places.get("S-1")).toBe("absent");
    expect(places.get("S-2")).toBe("lost");
  });
});
