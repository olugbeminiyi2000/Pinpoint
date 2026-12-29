// @vitest-environment jsdom
import { createElement as h, forwardRef, memo, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { afterEach, describe, expect, it } from "vitest";
import { fiberOf, readChain, type Fiber } from "../read-chain";

// Props written the way the build plugin writes them: data-pp on elements, data-pp-at on
// component uses. Tags are made with createElement so each test shows the exact props.
type Props = { children?: ReactNode; [key: string]: unknown };

const roots: Array<() => void> = [];
function draw(node: ReactNode): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  flushSync(() => root.render(node));
  roots.push(() => {
    root.unmount();
    host.remove();
  });
  return host;
}
afterEach(() => roots.splice(0).forEach((undo) => undo()));

const pick = (selector: string) => document.querySelector(selector)!;

describe("readChain on real React", () => {
  it("reads drawn at and every use site above, innermost first", () => {
    const Card = ({ children }: Props) => h("section", { "data-pp": "card-section" }, children);
    const Page = () => h(Card, { "data-pp-at": "page-card" }, h("span", { "data-pp": "page-span", id: "x" }, "42"));
    draw(h(Page, { "data-pp-at": "root-page" }));

    expect(readChain(pick("#x"))).toMatchObject({
      drawnAt: "page-span",
      usedAt: ["page-card", "root-page"],
      fiberFound: true,
    });
  });

  it("finds drawn at on the nearest stamped parent when the picked element has none", () => {
    const Total = () => h("p", { "data-pp": "total-p" }, h("b", { id: "plain" }, "9"));
    draw(h(Total, { "data-pp-at": "use-total" }));
    expect(readChain(pick("#plain"))).toMatchObject({ drawnAt: "total-p", usedAt: ["use-total"] });
  });

  it("keeps both uses when a component passes its props on, if the inner id comes last", () => {
    // Card's own use is X. Inside Card, <Inner {...props} data-pp-at="Y">: Y is written after
    // the spread, so it is not overwritten by X (D-026).
    const Inner = (props: Props) => h("div", { ...props, "data-pp": "inner-div", id: "inner" });
    const Card = (props: Props) => h(Inner, { ...props, "data-pp-at": "Y" });
    draw(h(Card, { "data-pp-at": "X" }));
    expect(readChain(pick("#inner")).usedAt).toEqual(["Y", "X"]);
  });

  it("loses the inner use when the id comes before the spread: the danger D-026 removes", () => {
    const Inner = (props: Props) => h("div", { "data-pp": "inner-div", ...props, id: "inner" });
    const Card = (props: Props) => h(Inner, { "data-pp-at": "Y", ...props });
    draw(h(Card, { "data-pp-at": "X" }));
    expect(readChain(pick("#inner")).usedAt).toEqual(["X"]);
  });

  it("lists a use once when memo and forwardRef wrap the component", () => {
    const Field = memo(forwardRef<HTMLInputElement, Props>(() => h("input", { "data-pp": "field-input", id: "f" })));
    draw(h(Field, { "data-pp-at": "use-field" }));
    expect(readChain(pick("#f")).usedAt).toEqual(["use-field"]);
  });

  it("follows a portal back to the component that opened it, not to where it sits in the page", () => {
    const Dialog = () => createPortal(h("div", { "data-pp": "dialog-div", id: "d" }, "Sure?"), document.body);
    const Page = () => h("main", { "data-pp": "page-main" }, h(Dialog, { "data-pp-at": "page-dialog" }));
    draw(h(Page, { "data-pp-at": "root-page" }));
    expect(pick("#d").parentElement).toBe(document.body);
    expect(readChain(pick("#d")).usedAt).toEqual(["page-dialog", "root-page"]);
  });

  it("finds the fiber through a parent when the picked element was added outside React", () => {
    const Box = () => h("div", { "data-pp": "box", id: "box" });
    draw(h(Box, { "data-pp-at": "use-box" }));
    const added = document.createElement("i");
    pick("#box").append(added);
    expect(readChain(added)).toMatchObject({ drawnAt: "box", usedAt: ["use-box"], fiberFound: true });
  });
});

describe("readChain without React", () => {
  it("says the tree could not be seen, instead of reporting no uses", () => {
    document.body.innerHTML = `<div data-pp="static"><span id="s"></span></div>`;
    expect(readChain(pick("#s"))).toEqual({ drawnAt: "static", usedAt: [], fiberFound: false, steps: 0 });
    expect(fiberOf(pick("#s"))).toBeNull();
  });

  it("stops after maxSteps on a damaged tree that loops", () => {
    const looped: Fiber = { return: null, memoizedProps: { "data-pp-at": "a" } };
    looped.return = looped;
    const el = document.createElement("div");
    Object.assign(el, { "__reactFiber$test": looped });
    const chain = readChain(el, 50);
    expect(chain.steps).toBe(50);
    expect(chain.usedAt).toEqual(["a"]);
  });
});
