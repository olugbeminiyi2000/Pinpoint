// @vitest-environment jsdom
// React's owner chain on a picked element (design.md 15), read from a real React development build.
import { createElement as h, forwardRef, memo } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { readOwners } from "../read-owners";

afterEach(() => {
  document.body.innerHTML = "";
});

const draw = (tree: unknown) => {
  const root = document.createElement("div");
  document.body.append(root);
  flushSync(() => createRoot(root).render(tree as never));
};

describe("the components that made an element (design.md 15)", () => {
  it("lists the components whose code wrote it, innermost first, passing through those that only hand on children", () => {
    function Card({ children }: { children?: unknown }) {
      return h("div", { id: "card" }, h("p", { id: "figure" }, "$21,200"), children as never);
    }
    function Frame({ children }: { children?: unknown }) {
      return h("section", null, children as never);
    }
    function SalesFigures() {
      return h(Frame, null, h(Card, null, h("span", { id: "note" }, "Up 3.6%")));
    }
    function Dashboard() {
      return h(SalesFigures);
    }
    draw(h(Dashboard));
    // The figure is written by Card; Card is written by SalesFigures, which Dashboard wrote.
    expect(readOwners(document.getElementById("figure")!)).toEqual(["Card", "SalesFigures", "Dashboard"]);
    // The note is written by SalesFigures, though it is drawn inside Card and Frame.
    expect(readOwners(document.getElementById("note")!)).toEqual(["SalesFigures", "Dashboard"]);
  });
  it("names components kept inside memo and forwardRef, and leaves out minified names", () => {
    const Inner = memo(function Badge() {
      return h("b", { id: "badge" }, "New");
    });
    const Field = forwardRef(function TextField(_props: unknown, ref) {
      return h("input", { id: "field", ref: ref as never });
    });
    function t() {
      return h("div", null, h(Inner), h(Field));
    }
    function Products() {
      return h(t);
    }
    draw(h(Products));
    expect(readOwners(document.getElementById("badge")!)).toEqual(["Badge", "Products"]);
    expect(readOwners(document.getElementById("field")!)).toEqual(["TextField", "Products"]);
  });
  it("follows a server component's own record of its owner", () => {
    const element = document.createElement("div");
    const serverPage = { name: "OverviewPage", owner: null };
    const card = { name: "TurnoverCard", owner: serverPage };
    Object.assign(element, { __reactFiber$x: { _debugOwner: card, return: null, memoizedProps: {} } });
    expect(readOwners(element)).toEqual(["TurnoverCard", "OverviewPage"]);
  });
  it("is left out for a production build, which keeps no owners, and stops on a loop", () => {
    const built = document.createElement("div");
    Object.assign(built, { __reactFiber$x: { return: null, memoizedProps: {} } });
    expect(readOwners(built)).toBeUndefined();
    const looped = document.createElement("div");
    const a: Record<string, unknown> = { name: "Alpha" };
    const b: Record<string, unknown> = { name: "Beta", owner: a };
    a.owner = b;
    Object.assign(looped, { __reactFiber$x: { _debugOwner: a, return: null, memoizedProps: {} } });
    expect(readOwners(looped)).toEqual(["Alpha", "Beta"]);
  });
});
