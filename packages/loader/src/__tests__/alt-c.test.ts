// @vitest-environment jsdom
// In a file of its own: every loader started in a test file keeps its listeners on that file's
// window, and on a real page there is only ever one.
import { expect, it, vi } from "vitest";
import { startPinpoint } from "../start";

it("remembers Alt+C pressed before the widget has arrived, and the app never sees the keys (D-049, D-059)", () => {
  window.history.replaceState(null, "", "/orders?pp=1");
  startPinpoint({ project: "sample", server: "http://localhost:3475" });
  expect(window.__pinpoint?.asked).toBe(false);
  const appSaw = vi.fn();
  document.addEventListener("keydown", appSaw);
  const alt = new KeyboardEvent("keydown", { key: "c", code: "KeyC", altKey: true, bubbles: true, cancelable: true });
  document.body.dispatchEvent(alt);
  expect(window.__pinpoint?.asked).toBe(true);
  // The widget was already on its way: it is fetched once, not again.
  expect([...document.head.querySelectorAll("script[data-pinpoint-ui]")].map((script) => script.getAttribute("src"))).toEqual(["http://localhost:3475/widget/widget.js"]);
  expect(alt.defaultPrevented).toBe(true);
  expect(appSaw).not.toHaveBeenCalled();
});
