// @vitest-environment jsdom
// How the widget's screen starts: it arrives folded as soon as Pinpoint wakes, and opens picking
// only if the reviewer asked for it while it was on its way (D-059).
import { render } from "preact";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PinpointHub } from "@pinpointjs/loader";
import type { ApiClient } from "../../send/api-client";
import type { Outbox } from "../../send/outbox";
import { App } from "../app";

let root: HTMLElement;
beforeEach(() => {
  localStorage.clear();
  root = document.createElement("div");
  document.body.append(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});
// Preact runs effects after the next frame, or after 100 ms at the latest; that timer must fire
// before the file's browser stand-in is taken down, or it finds no cancelAnimationFrame.
afterAll(() => new Promise((resolve) => setTimeout(resolve, 150)));

const hubWith = (asked: boolean): PinpointHub => ({
  version: 1,
  project: "sample",
  server: "http://localhost:3475",
  build: { project: "sample", mode: "dev", environment: "local", commit: null, changed: true },
  requests: () => [],
  errors: () => [],
  steps: () => [],
  context: () => ({}),
  setContext: () => {},
  launcher: { hide: () => {}, show: () => {} },
  isOurs: () => false,
  intercept: null,
  asked,
});

const draw = (hub: PinpointHub) => {
  const api = { project: () => new Promise(() => {}), pins: () => new Promise(() => {}), permissions: () => new Promise(() => {}), access: () => new Promise(() => {}) } as unknown as ApiClient;
  const outbox = { send: vi.fn() } as unknown as Outbox;
  render(<App hub={hub} win={window} api={api} outbox={outbox} ours={(node) => node instanceof Node && root.contains(node)} onTurnOff={vi.fn()} />, root);
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

it("arrives folded, not picking, when nobody asked yet", async () => {
  draw(hubWith(false));
  await settle();
  expect(root.querySelector(".fold-button")).not.toBeNull();
  expect(root.querySelector(".toolbar")).toBeNull();
});

it("opens picking at once when Alt+C or the loader's button asked for it on the way", async () => {
  draw(hubWith(true));
  await settle();
  expect(root.querySelector(".fold-button")).toBeNull();
  expect(root.querySelector(".toolbar .button.main")?.textContent).toBe("Exit comment mode");
});

it("shrinks while picking goes on, and opens the bar from the corner (D-064)", async () => {
  draw(hubWith(true));
  await settle();
  root.querySelector<HTMLButtonElement>('.toolbar button[aria-label="Shrink to the corner"]')!.click();
  await settle();
  expect(root.querySelector(".toolbar")).toBeNull();
  expect(root.querySelector(".folded.on .fold-button")).not.toBeNull();
  // Picking goes on: the corner button opens the bar, still picking.
  root.querySelector<HTMLButtonElement>(".folded.on .fold-button")!.click();
  await settle();
  expect(root.querySelector(".toolbar .button.main")?.textContent).toBe("Exit comment mode");
});

it("keeps the last state: picking starts shrunk if the bar was left shrunk, in this browser (D-065)", async () => {
  const hub = hubWith(true);
  draw(hub);
  await settle();
  root.querySelector<HTMLButtonElement>('.toolbar button[aria-label="Shrink to the corner"]')!.click();
  await settle();
  // Alt+C stops picking: the plain button, no ring.
  hub.intercept!(new KeyboardEvent("keydown", { code: "KeyC", altKey: true, cancelable: true }));
  await settle();
  expect(root.querySelector(".folded")!.classList.contains("on")).toBe(false);
  // Picking again starts shrunk, as it was left.
  root.querySelector<HTMLButtonElement>(".fold-button")!.click();
  await settle();
  expect(root.querySelector(".toolbar")).toBeNull();
  expect(root.querySelector(".folded.on")).not.toBeNull();
  // A fresh page (the widget drawn again) still remembers; opening the bar is remembered too.
  render(null, root);
  draw(hubWith(true));
  await settle();
  expect(root.querySelector(".folded.on")).not.toBeNull();
  root.querySelector<HTMLButtonElement>(".folded.on .fold-button")!.click();
  await settle();
  render(null, root);
  draw(hubWith(true));
  await settle();
  expect(root.querySelector(".toolbar .button.main")?.textContent).toBe("Exit comment mode");
});
