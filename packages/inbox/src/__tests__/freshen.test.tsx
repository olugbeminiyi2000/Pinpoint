// @vitest-environment jsdom
// useFreshen: when a page reads again by itself, so changes made elsewhere show without a reload.
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FRESHEN_EVERY, THREAD_EVERY, useFreshen } from "../lib/use-freshen";

let shown: DocumentVisibilityState = "visible";

beforeEach(() => {
  vi.useFakeTimers();
  shown = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => shown);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useFreshen", () => {
  it("reads again every half minute while the page is looked at, never while it is hidden", () => {
    const again = vi.fn();
    renderHook(() => useFreshen(again));
    vi.advanceTimersByTime(FRESHEN_EVERY - 1);
    expect(again).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(again).toHaveBeenCalledTimes(1);
    shown = "hidden";
    vi.advanceTimersByTime(FRESHEN_EVERY * 3);
    expect(again).toHaveBeenCalledTimes(1);
  });

  it("reads as often as it is told, for an open conversation (D-181)", () => {
    const again = vi.fn();
    renderHook(() => useFreshen(again, true, THREAD_EVERY));
    vi.advanceTimersByTime(THREAD_EVERY - 1);
    expect(again).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(again).toHaveBeenCalledTimes(1);
  });

  it("reads once when the window is come back to, though both events fire", () => {
    const again = vi.fn();
    renderHook(() => useFreshen(again));
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(again).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1_000);
    window.dispatchEvent(new Event("focus"));
    expect(again).toHaveBeenCalledTimes(2);
  });

  it("does nothing while off, and stops when the page goes", () => {
    const again = vi.fn();
    const { rerender, unmount } = renderHook(({ on }) => useFreshen(again, on), { initialProps: { on: false } });
    window.dispatchEvent(new Event("focus"));
    vi.advanceTimersByTime(FRESHEN_EVERY);
    expect(again).not.toHaveBeenCalled();
    rerender({ on: true });
    window.dispatchEvent(new Event("focus"));
    expect(again).toHaveBeenCalledTimes(1);
    unmount();
    vi.advanceTimersByTime(FRESHEN_EVERY * 2);
    window.dispatchEvent(new Event("focus"));
    expect(again).toHaveBeenCalledTimes(1);
  });

  it("calls the newest function it was given", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderHook(({ fn }) => useFreshen(fn), { initialProps: { fn: first } });
    rerender({ fn: second });
    window.dispatchEvent(new Event("focus"));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
