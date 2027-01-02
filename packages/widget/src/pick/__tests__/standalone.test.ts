// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { anchorSchema } from "@pinpointjs/shared";
import { anchorOf } from "../anchor";
import { targetsFor } from "../targets";
import { findElement, tablePage } from "../../pins/find-element";

afterEach(() => { document.body.innerHTML = ""; vi.restoreAllMocks(); });
const ours = (node: EventTarget | null) => node instanceof Element && !!node.closest("[data-pinpoint-ui]");

it("captures a plain button without a source id and finds its pin after the layout changes", () => {
  document.body.innerHTML = '<main><button>Buy now</button></main>';
  const button = document.querySelector("button")!;
  button.setAttribute("data-pp", "unrelated host value");
  const anchor = anchorSchema.parse(anchorOf(button, window, undefined, true));
  expect(anchor).toMatchObject({ pp_id: null, text: "Buy now", accessible_name: "Buy now", usage_chain: [], fiber_found: false });
  expect(findElement(anchor, tablePage(document, ours), document, ours)?.by).toBe("path");
  const wrapper = document.createElement("section");
  button.replaceWith(wrapper);
  wrapper.append(button);
  expect(findElement(anchor, tablePage(document, ours), document, ours)).toMatchObject({ element: button, sure: false, by: "text" });
  button.textContent = "Something unrelated";
  expect(findElement(anchor, tablePage(document, ours), document, ours)).toBeNull();
});

it("selects unstamped and dynamically added parts while excluding Pinpoint and hidden helpers", () => {
  document.body.innerHTML = '<main><button>Buy now</button><button hidden>Hidden</button><div data-pinpoint-ui><button>Ours</button></div></main>';
  const targets = targetsFor(true, ours);
  const button = document.querySelector("button")!;
  vi.spyOn(button, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 10, 100, 40));
  Object.defineProperty(document, "elementsFromPoint", { configurable: true, value: () => [button] });
  expect(targets.at(document, 30, 30)).toBe(button);
  expect(targets.from(document.querySelector("[hidden]"))).toBeNull();
  expect(targets.from(document.querySelector("[data-pinpoint-ui] button"))).toBeNull();
  const dynamic = document.createElement("button");
  document.querySelector("main")!.append(dynamic);
  expect(targets.from(dynamic)).toBe(dynamic);
  expect(document.querySelectorAll("[data-pp]")).toHaveLength(0);
  expect(targetsFor(false, ours).from(button)).toBeNull();
});

it("supports parent, child, sibling and dragged-area selection without markers", () => {
  document.body.innerHTML = '<main><section><button>First</button><button>Second</button></section></main>';
  const section = document.querySelector("section")!;
  const [first, second] = [...document.querySelectorAll("button")];
  vi.spyOn(section, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 10, 300, 180));
  vi.spyOn(first!, "getBoundingClientRect").mockReturnValue(new DOMRect(20, 20, 100, 40));
  vi.spyOn(second!, "getBoundingClientRect").mockReturnValue(new DOMRect(20, 80, 100, 40));
  Object.defineProperty(document, "elementsFromPoint", { configurable: true, value: () => [first, section] });
  const targets = targetsFor(true, ours);
  expect(targets.bigger(first!)).toBe(section);
  expect(targets.smaller(section)).toBe(first);
  expect(targets.neighbour(first!, 1)).toBe(second);
  expect(targets.holding(document, { x: 15, y: 15, w: 200, h: 130 })).toBe(section);
});
