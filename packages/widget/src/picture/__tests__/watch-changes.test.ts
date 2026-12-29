// @vitest-environment jsdom
// Noticing a page that changes while its picture is copied (D-063).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { watchChanges } from "../watch-changes";

// A stand-in for the real copy: Pinpoint's own reading (which touches the page and puts it back),
// then the copy, during which a test may change the page, then the end of the copy.
const copying = vi.hoisted(() => ({ tries: 0, during: (() => undefined) as (tries: number) => unknown }));
vi.mock("../capture-screen", () => ({
  captureScreen: async (doc: Document, _skip: unknown, hooks: { readDone?(): void; copied?(): void }) => {
    const figure = doc.getElementById("figure")!;
    figure.setAttribute("style", "position: relative");
    figure.removeAttribute("style");
    hooks.readDone?.();
    await new Promise((resolve) => setTimeout(resolve));
    copying.during(++copying.tries);
    await new Promise((resolve) => setTimeout(resolve));
    hooks.copied?.();
    return doc.createElement("canvas");
  },
}));
const { copyWhileStill } = await import("../take-pictures");

const box = (r: { x: number; y: number; w: number; h: number }) => () =>
  ({ left: r.x, top: r.y, right: r.x + r.w, bottom: r.y + r.h, width: r.w, height: r.h, x: r.x, y: r.y, toJSON: () => r }) as DOMRect;
const ours = (node: Node) => node.nodeType === 1 && (node as Element).hasAttribute("data-pinpoint-ui");
const settle = () => new Promise((resolve) => setTimeout(resolve));

let figure: HTMLElement, below: HTMLElement, mine: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = `<p id="figure">$12,480</p><p id="below">Later</p><div data-pinpoint-ui><span id="mine">Sending</span></div>`;
  figure = document.getElementById("figure")!;
  below = document.getElementById("below")!;
  mine = document.getElementById("mine")!;
  figure.getBoundingClientRect = box({ x: 10, y: 10, w: 80, h: 20 });
  below.getBoundingClientRect = box({ x: 10, y: 5000, w: 80, h: 20 });
  mine.getBoundingClientRect = box({ x: 900, y: 700, w: 80, h: 20 });
  copying.tries = 0;
  copying.during = () => undefined;
});

describe("the change watcher", () => {
  it("counts a change on the screen made while the page is copied", async () => {
    const watch = watchChanges(document, ours);
    watch.readDone();
    figure.firstChild!.nodeValue = "$12,512";
    await settle();
    expect(watch.stop()).toBe(true);
  });
  it("leaves out Pinpoint's own reading, its own parts, what is below the screen, and what comes after the copy", async () => {
    const watch = watchChanges(document, ours);
    figure.setAttribute("style", "position: relative");
    figure.removeAttribute("style");
    watch.readDone();
    mine.textContent = "Sent as SAMPLE-3";
    below.textContent = "Later still";
    await settle();
    expect(watch.stop()).toBe(false);
    figure.textContent = "$0";
    await settle();
    expect(watch.stop()).toBe(false);
  });
  it("leaves out the picture library's own helper frame, and things added out of sight", async () => {
    const watch = watchChanges(document, ours);
    watch.readDone();
    // modern-screenshot adds a hidden frame to the body while it copies; its border still has a size.
    const helper = document.createElement("iframe");
    helper.id = "__SANDBOX__abc";
    helper.getBoundingClientRect = box({ x: 0, y: 0, w: 4, h: 4 });
    document.body.appendChild(helper);
    helper.setAttribute("srcdoc", "<!DOCTYPE html>");
    const hidden = document.createElement("div");
    hidden.getBoundingClientRect = box({ x: 0, y: 0, w: 0, h: 0 });
    document.body.appendChild(hidden);
    await settle();
    expect(watch.stop()).toBe(false);
  });
  it("counts something shown added, or something taken away from a place on the screen", async () => {
    const added = watchChanges(document, ours);
    added.readDone();
    const banner = document.createElement("p");
    banner.getBoundingClientRect = box({ x: 0, y: 0, w: 300, h: 40 });
    document.body.prepend(banner);
    await settle();
    expect(added.stop()).toBe(true);
    const removed = watchChanges(document, ours);
    removed.readDone();
    figure.firstChild!.remove();
    await settle();
    expect(removed.stop()).toBe(true);
  });
});

describe("a copy while the page is still (D-063)", () => {
  it("is taken once when nothing changes", async () => {
    expect(await copyWhileStill(document, ours)).toMatchObject({ mixed: false, tries: 1 });
  });
  it("is taken again after one change, and not marked", async () => {
    copying.during = (n) => n === 1 && (figure.textContent = "$12,512");
    expect(await copyWhileStill(document, ours)).toMatchObject({ mixed: false, tries: 2 });
  });
  it("is kept and marked possibly mixed when the page changes again", async () => {
    copying.during = (n) => (figure.textContent = `$${n}`);
    expect(await copyWhileStill(document, ours)).toMatchObject({ mixed: true, tries: 2 });
  });
});
