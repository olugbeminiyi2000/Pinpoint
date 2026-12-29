// The part of the window the screen shows: the whole-screen picture is cut to it (D-063).
import { expect, it } from "vitest";
import { visibleArea } from "../take-pictures";

const windowOf = (visualViewport: object | null) => ({ innerWidth: 390, innerHeight: 844, visualViewport }) as unknown as Window;

it("is the part a reviewer zoomed in to, not the whole window", () => {
  expect(visibleArea(windowOf({ offsetLeft: 100, offsetTop: 200, width: 195, height: 422 }))).toEqual({ x: 100, y: 200, width: 195, height: 422 });
});
it("never starts outside the window, when a page is pulled past its edge", () => {
  expect(visibleArea(windowOf({ offsetLeft: -3, offsetTop: -40, width: 390, height: 844 }))).toEqual({ x: 0, y: 0, width: 390, height: 844 });
});
it("is the whole window where the browser does not say", () => {
  expect(visibleArea(windowOf(null))).toEqual({ x: 0, y: 0, width: 390, height: 844 });
});
