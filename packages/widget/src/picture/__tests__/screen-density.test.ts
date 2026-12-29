// The picture's pixels for each CSS pixel: what the screen shows, in every engine (D-063).
import { describe, expect, it } from "vitest";
import { screenDensity } from "../capture-screen";

// A window as an engine reports it: its pixel ratio, the device's ratio in the resolution media
// query, the visual viewport's zoom, and the window's size in CSS pixels.
const windowOf = (o: { reported: number; device: number | null; zoom: number | null; width?: number; height?: number }) =>
  ({
    devicePixelRatio: o.reported,
    innerWidth: o.width ?? 390,
    innerHeight: o.height ?? 844,
    visualViewport: o.zoom === null ? null : { scale: o.zoom },
    matchMedia:
      o.device === null
        ? undefined
        : (query: string) => {
            const exact = /^\(resolution: ([\d.]+)dppx\)$/.exec(query);
            const min = /^\(min-resolution: ([\d.]+)dppx\)$/.exec(query);
            return { matches: exact ? Number(exact[1]) === o.device : min ? o.device! >= Number(min[1]) : false };
          },
  }) as unknown as Window;

describe("the screen's density", () => {
  it("is the pixel ratio on a desktop, with no zoom", () => {
    expect(screenDensity(windowOf({ reported: 2, device: 2, zoom: 1, width: 1440, height: 900 }))).toBe(2);
  });
  it("follows the zoom of a zoomed-out page, as Chromium reports it (ratio kept, zoom in the viewport)", () => {
    expect(screenDensity(windowOf({ reported: 3, device: 3, zoom: 390 / 1404, width: 1404, height: 3039 }))).toBeCloseTo(1170 / 1404, 3);
  });
  it("counts the zoom once where WebKit folds it into the reported ratio, reading the device's ratio from the media query", () => {
    expect(screenDensity(windowOf({ reported: 3 * 0.398, device: 3, zoom: 0.398, width: 980, height: 2120 }))).toBeCloseTo(3 * 0.398, 2);
  });
  it("is sharper when the reviewer zooms in", () => {
    expect(screenDensity(windowOf({ reported: 3, device: 3, zoom: 2 }))).toBe(6);
  });
  it("falls back to the reported ratio where there is no media query or viewport", () => {
    expect(screenDensity(windowOf({ reported: 1.5, device: null, zoom: null }))).toBe(1.5);
  });
  it("stays within what one canvas can hold", () => {
    const d = screenDensity(windowOf({ reported: 3, device: 3, zoom: 4 }));
    expect(390 * 844 * d * d).toBeLessThanOrEqual(16_000_000 + 1);
  });
});
