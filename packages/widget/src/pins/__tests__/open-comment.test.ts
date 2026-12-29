// @vitest-environment jsdom
// Open in app (design.md 13.3, 8.4, D-158): which steps are repeated, how a press is made, where the
// replay stops and what it leaves for the person, and the address forgetting `pp_open`.
import type { StepRecord } from "@pinpointjs/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FORGET_AGAIN_MS, forgetOpen, openNumber, stateToKeep, pageOf, planReplay, press, replay, STEP_GAP_MS, STEP_WAIT_MS, stepElement, stepWords } from "../open-comment";

const notOurs = () => false;
const step = (more: Partial<StepRecord>): StepRecord => ({ kind: "click", pp_id: "src/menu.tsx:4:2", index: 0, name: "Actions", key: null, path: "/orders", wrote: false, at: "2026-12-27T09:00:00.000Z", ...more });

// jsdom draws nothing: a part is given a box so it counts as shown.
function part(id: string, text: string, onPress?: () => void): HTMLElement {
  const element = document.createElement("button");
  element.setAttribute("data-pp", id);
  element.textContent = text;
  element.getBoundingClientRect = () => ({ left: 10, top: 10, width: 80, height: 20, right: 90, bottom: 30, x: 10, y: 10, toJSON: () => ({}) }) as DOMRect;
  if (onPress) element.addEventListener("click", onPress);
  document.body.append(element);
  return element;
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

describe("which steps are repeated", () => {
  it("takes only the steps since the page was loaded: the last run made on this page", () => {
    const steps = [step({ path: "/orders", name: "Old" }), step({ path: "/home", name: "Moved" }), step({ path: "/orders?pp=1", name: "Actions" }), step({ path: "/orders", name: "Refund" })];
    expect(planReplay(steps, "/orders").press.map((s) => s.name)).toEqual(["Actions", "Refund"]);
    expect(planReplay(steps, "/home").press).toEqual([]);
  });

  it("never repeats a step that changed data: it and those after it are only listed", () => {
    const steps = [step({ name: "Actions" }), step({ name: "Save", wrote: true }), step({ name: "Close" })];
    expect(planReplay(steps, "/orders")).toEqual({ press: [steps[0]], listed: [steps[1], steps[2]], why: "wrote" });
  });

  it("reads a page without Pinpoint's own switches, keeping the app's query", () => {
    expect(pageOf("/orders?pp=1&tab=2&pp_open=SAMPLE-4")).toBe("/orders?tab=2");
    expect(pageOf("/orders?pp=1")).toBe("/orders");
    expect(pageOf("/orders")).toBe("/orders");
  });

  it("goes only to what looks like a comment number", () => {
    expect(openNumber("sample-42")).toBe("SAMPLE-42");
    expect(openNumber("my-app-7")).toBe("MY-APP-7");
    for (const asked of [null, undefined, "", "42", "SAMPLE", "SAMPLE-", "SAMPLE-4x", "<b>-1", `${"a".repeat(33)}-1`]) expect(openNumber(asked)).toBeNull();
  });
});

describe("repeating the steps", () => {
  it("finds a step's part by its id at its place among the same, never one of Pinpoint's own", () => {
    part("row", "First");
    const second = part("row", "Second");
    expect(stepElement(step({ pp_id: "row", index: 1 }), document, notOurs)).toBe(second);
    expect(stepElement(step({ pp_id: "row", index: 2 }), document, notOurs)).toBeNull();
    expect(stepElement(step({ pp_id: "row", index: 1 }), document, (node) => node === second)).toBeNull();
  });

  it("presses as a person does: pointer, mouse and click, in that order, where the part is", () => {
    const button = part("b", "Open");
    const heard: string[] = [];
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) button.addEventListener(type, (e) => heard.push(`${type}@${(e as MouseEvent).clientX},${(e as MouseEvent).clientY}`));
    press(button, window);
    expect(heard).toEqual(["pointerdown@50,20", "mousedown@50,20", "pointerup@50,20", "mouseup@50,20", "click@50,20"]);
    expect(document.activeElement).toBe(button);
  });

  it("repeats each step once its part is there, a menu's item after the menu opens", async () => {
    const pressed: string[] = [];
    part("src/menu.tsx:4:2", "Actions", () => {
      pressed.push("Actions");
      setTimeout(() => part("src/menu-item.tsx:9:2", "Refund", () => pressed.push("Refund")), 50);
    });
    const done = await replay(planReplay([step({}), step({ pp_id: "src/menu-item.tsx:9:2", name: "Refund" })], "/orders"), window, notOurs);
    expect(pressed).toEqual(["Actions", "Refund"]);
    expect(done).toEqual({ listed: [], why: null });
  });

  it("gives the app a moment after each press before the next", async () => {
    vi.useFakeTimers();
    const pressed: string[] = [];
    part("first", "First", () => pressed.push("First"));
    part("second", "Second", () => pressed.push("Second"));
    const running = replay({ press: [step({ pp_id: "first" }), step({ pp_id: "second" })], listed: [], why: null }, window, notOurs);
    await vi.advanceTimersByTimeAsync(STEP_GAP_MS - 1);
    expect(pressed).toEqual(["First"]);
    await vi.advanceTimersByTimeAsync(1);
    expect(pressed).toEqual(["First", "Second"]);
    await vi.advanceTimersByTimeAsync(STEP_GAP_MS);
    await running;
  });

  it("sends Esc as a key, and presses for Enter or Space", async () => {
    const box = part("dialog", "Dialog");
    const keys: string[] = [];
    box.addEventListener("keydown", (e) => keys.push(e.key));
    let clicks = 0;
    box.addEventListener("click", () => clicks++);
    await replay({ press: [step({ kind: "key", key: "Escape", pp_id: "dialog" }), step({ kind: "key", key: "Enter", pp_id: "dialog" })], listed: [], why: null }, window, notOurs);
    expect(keys).toEqual(["Escape"]);
    expect(clicks).toBe(1);
  });

  it("stops at a part that does not come, leaving it and the rest for the person", async () => {
    vi.useFakeTimers();
    part("src/menu.tsx:4:2", "Actions");
    const steps = [step({}), step({ pp_id: "gone", name: "Refund" }), step({ pp_id: "later", name: "Confirm" })];
    const running = replay({ press: steps, listed: [], why: null }, window, notOurs);
    await vi.advanceTimersByTimeAsync(STEP_WAIT_MS + 1000);
    expect(await running).toEqual({ listed: [steps[1], steps[2]], why: "lost" });
  });

  it("keeps a step that changed data listed, after repeating those before it", async () => {
    let pressed = 0;
    part("src/menu.tsx:4:2", "Actions", () => pressed++);
    const save = step({ pp_id: "save", name: "Save", wrote: true });
    expect(await replay(planReplay([step({}), save], "/orders"), window, notOurs)).toEqual({ listed: [save], why: "wrote" });
    expect(pressed).toBe(1);
  });

  it("says each left step plainly", () => {
    expect(stepWords(step({ name: "Button: Save" }))).toBe("Press Button: Save");
    expect(stepWords(step({ kind: "key", key: "Escape" }))).toBe("Press Esc");
    expect(stepWords(step({ name: "" }))).toBe("Press a part of the page");
  });
});

describe("the address afterwards", () => {
  it("forgets pp_open, keeping the rest, without moving the page", () => {
    window.history.replaceState({ app: 1 }, "", "/orders?tab=2&pp=1&pp_open=SAMPLE-4#line");
    forgetOpen(window);
    expect(window.location.pathname + window.location.search + window.location.hash).toBe("/orders?tab=2&pp=1#line");
    expect(window.history.state).toEqual({ app: 1 });
  });

  it("is taken in by Next.js: its own markers are left out of the state handed over (D-160)", () => {
    // Next.js lets a change carrying its markers through untouched, and takes in only the others.
    const original = window.history.replaceState.bind(window.history);
    const takenIn: string[] = [];
    window.history.replaceState = (data: unknown, unused: string, url?: string | URL | null) => {
      const marked = !!data && typeof data === "object" && ("__NA" in data || "_N" in data);
      if (!marked && url) takenIn.push(String(url));
      original(data, unused, url);
    };
    try {
      original({ __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: { tree: 1 }, key: "k1" }, "", "/orders?pp=1&pp_open=SAMPLE-4");
      forgetOpen(window);
      expect(takenIn).toEqual(["/orders?pp=1"]);
      expect(window.history.state).toEqual({ key: "k1" });
    } finally {
      window.history.replaceState = original;
    }
  });

  it("takes it out again when a router that is still starting writes it back", () => {
    vi.useFakeTimers();
    try {
      window.history.replaceState(null, "", "/?pp=1&pp_open=SAMPLE-4");
      forgetOpen(window);
      expect(window.location.search).toBe("?pp=1");
      // The router starts and writes back the address it began with.
      vi.advanceTimersByTime(FORGET_AGAIN_MS[0]! - 100);
      window.history.replaceState(null, "", "/?pp=1&pp_open=SAMPLE-4");
      vi.advanceTimersByTime(100);
      expect(window.location.search).toBe("?pp=1");
      // Late too: it looks for ten seconds (9 seconds in, written back; gone at 10).
      vi.advanceTimersByTime(9_000 - FORGET_AGAIN_MS[0]!);
      window.history.replaceState(null, "", "/?pp=1&pp_open=SAMPLE-4");
      vi.advanceTimersByTime(1_000);
      expect(window.location.search).toBe("?pp=1");
      // After the last look, it is the app's own address again.
      window.history.replaceState(null, "", "/?pp=1&pp_open=SAMPLE-4");
      vi.advanceTimersByTime(60_000);
      expect(window.location.search).toBe("?pp=1&pp_open=SAMPLE-4");
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps any other router's state as it is", () => {
    const state = { usr: null, key: "a1", idx: 3 };
    expect(stateToKeep(state)).toBe(state);
    expect(stateToKeep(null)).toBeNull();
    expect(stateToKeep("text")).toBe("text");
    expect(stateToKeep({ _N: true, as: "/x" })).toEqual({ as: "/x" });
  });
});
