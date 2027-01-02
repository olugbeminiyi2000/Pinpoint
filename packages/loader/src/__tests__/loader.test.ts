// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shortName } from "../record-steps";
import { ringBuffer } from "../ring-buffer";
import { startPinpoint } from "../start";
import { onKey, shouldWake } from "../wake";
import { installFrom } from "../install";

const SERVER = "http://localhost:3475";
const original = {
  fetch: window.fetch,
  open: XMLHttpRequest.prototype.open,
  send: XMLHttpRequest.prototype.send,
  consoleError: console.error,
  getContext: HTMLCanvasElement.prototype.getContext,
};

function goTo(search: string) {
  window.history.replaceState(null, "", `/orders${search}`);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  goTo("");
});

afterEach(() => {
  delete window.__pinpoint;
  window.fetch = original.fetch;
  XMLHttpRequest.prototype.open = original.open;
  XMLHttpRequest.prototype.send = original.send;
  console.error = original.consoleError;
  HTMLCanvasElement.prototype.getContext = original.getContext;
  document.querySelectorAll("pinpoint-launcher, script[data-pinpoint-ui]").forEach((node) => node.remove());
  document.body.innerHTML = "";
});

const widgetScripts = () => document.head.querySelectorAll("script[data-pinpoint-ui]");
const launcherButton = () => document.querySelector("pinpoint-launcher")?.shadowRoot?.querySelector("button");

describe("waking up (design.md 5.2)", () => {
  it("stays asleep without pp in the address or a remembered switch", () => {
    expect(shouldWake("", window, "sample")).toBe(false);
    expect(shouldWake("?page=2&q=apples", window, "sample")).toBe(false);
    expect(localStorage.length).toBe(0);
  });

  it("wakes with ?pp=1, remembers it for the project, and forgets with ?pp=0", () => {
    expect(shouldWake("?pp=1", window, "sample")).toBe(true);
    expect(localStorage.getItem(onKey("sample"))).toBe("1");
    expect(shouldWake("", window, "sample")).toBe(true);
    expect(shouldWake("", window, "other")).toBe(false);
    expect(shouldWake("?pp=0", window, "sample")).toBe(false);
    expect(shouldWake("", window, "sample")).toBe(false);
  });

  it("keeps review activation in the current tab and stops waking at expiry", () => {
    expect(shouldWake("?pp=review", window, "sample")).toBe(true);
    expect(localStorage.length).toBe(0);
    expect(shouldWake("", window, "sample")).toBe(false);
    sessionStorage.setItem(onKey("sample"), String(Date.now() + 60_000));
    expect(shouldWake("", window, "sample")).toBe(true);
    expect(shouldWake("", window, "other")).toBe(false);
    sessionStorage.setItem(onKey("sample"), String(Date.now()));
    expect(shouldWake("", window, "sample")).toBe(false);
  });

  it("removes the launch code before the standalone widget downloads", () => {
    goTo("?page=2&pp=review#pp_review=example");
    const script = document.createElement("script");
    script.src = SERVER + "/widget/install.js";
    script.dataset.site = "sample";
    expect(installFrom(script)).toBe(true);
    expect(window.location.search).toBe("?page=2");
    expect(window.location.hash).toBe("");
    expect(window.__pinpoint?.reviewCode).toBe("example");
    expect(localStorage.length).toBe(0);
  });

  it("is not fooled by a parameter that only contains pp", () => {
    expect(shouldWake("?app=1&ppx=2", window, "sample")).toBe(false);
  });

  it("still follows the address when the browser refuses storage", () => {
    const refusing = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); }, removeItem: () => { throw new Error("denied"); } };
    const blocked = { localStorage: refusing } as unknown as Window;
    expect(shouldWake("?pp=1", blocked, "sample")).toBe(true);
    expect(shouldWake("", blocked, "sample")).toBe(false);
  });
});

describe("asleep: the host app pays nothing (rule 2)", () => {
  it("patches nothing and adds nothing", () => {
    expect(startPinpoint({ project: "sample", server: SERVER })).toBe(false);
    expect(window.fetch).toBe(original.fetch);
    expect(XMLHttpRequest.prototype.open).toBe(original.open);
    expect(console.error).toBe(original.consoleError);
    expect(HTMLCanvasElement.prototype.getContext).toBe(original.getContext);
    expect(window.__pinpoint).toBeUndefined();
    expect(document.querySelector("pinpoint-launcher")).toBeNull();
  });
});

describe("awake", () => {
  beforeEach(() => goTo("?pp=1"));

  it("starts standalone capture with honest build facts and does not replace a running instance", () => {
    const script = document.createElement("script");
    script.src = SERVER + "/widget/install.js";
    script.dataset.site = "sample";
    expect(installFrom(script)).toBe(true);
    expect(window.__pinpoint?.standalone).toEqual({ environment: "demo" });
    expect(window.__pinpoint?.build).toBeNull();
    script.dataset.environment = "production";
    expect(installFrom(script)).toBe(false);
    expect(window.__pinpoint?.standalone?.environment).toBe("demo");
  });

  it("fetches the widget at once, shows no button of its own, and opens the hub with the build's facts (D-059)", () => {
    const build = JSON.stringify({ project: "sample", mode: "dev", environment: "local", commit: null, changed: true });
    expect(startPinpoint({ project: "sample", server: `${SERVER}/`, build })).toBe(true);
    expect([...widgetScripts()].map((script) => script.getAttribute("src"))).toEqual([`${SERVER}/widget/widget.js`]);
    expect(document.querySelector("pinpoint-launcher")).toBeNull();
    expect(window.__pinpoint?.asked).toBe(false);
    expect(window.__pinpoint?.server).toBe(SERVER);
    expect(window.__pinpoint?.build).toMatchObject({ mode: "dev" });
    expect(startPinpoint({ project: "sample", server: SERVER })).toBe(false);
  });

  it("shows its own button only when the widget cannot be fetched, and a click tries again, asking to pick (D-059)", async () => {
    const settle = () => new Promise((resolve) => setTimeout(resolve));
    startPinpoint({ project: "sample", server: SERVER });
    widgetScripts()[0]!.dispatchEvent(new Event("error"));
    await settle();
    expect(launcherButton()?.textContent).toBe("Pinpoint can't connect right now. Try again");
    expect(launcherButton()?.hasAttribute("data-failed")).toBe(true);
    launcherButton()!.click();
    expect(launcherButton()?.textContent).toBe("Opening…");
    expect(launcherButton()?.hasAttribute("data-failed")).toBe(false);
    expect(widgetScripts()).toHaveLength(1);
    expect(window.__pinpoint?.asked).toBe(true);
    widgetScripts()[0]!.dispatchEvent(new Event("error"));
    await settle();
    expect(document.querySelectorAll("pinpoint-launcher")).toHaveLength(1);
    expect(launcherButton()?.textContent).toBe("Pinpoint can't connect right now. Try again");
  });

  it("says the build has no ids when the app was not built through pinpoint-build", () => {
    startPinpoint({ project: "sample", server: SERVER, build: undefined });
    expect(window.__pinpoint?.build).toBeNull();
  });

  it("records a request and hands back the browser's own promise unchanged", async () => {
    const response = new Response("hello", { status: 201, headers: { "content-length": "5" } });
    const promise = Promise.resolve(response);
    window.fetch = vi.fn(() => promise);
    startPinpoint({ project: "sample", server: SERVER });
    const answer = window.fetch("/api/orders", { method: "post" });
    expect(answer).toBe(promise);
    expect(await answer).toBe(response);
    await Promise.resolve();
    expect(window.__pinpoint!.requests()).toEqual([
      expect.objectContaining({ method: "POST", url: "http://localhost:3000/api/orders", status: 201, bytes: 5 }),
    ]);
  });

  it("passes a failed request's failure on to the app, and records it with no status", async () => {
    window.fetch = vi.fn(() => Promise.reject(new TypeError("network down")));
    startPinpoint({ project: "sample", server: SERVER });
    await expect(window.fetch("/api/products")).rejects.toThrow("network down");
    expect(window.__pinpoint!.requests()[0]).toMatchObject({ method: "GET", status: null });
  });

  it("leaves out Pinpoint's own calls to its server", async () => {
    window.fetch = vi.fn(() => Promise.resolve(new Response("{}")));
    startPinpoint({ project: "sample", server: SERVER });
    await window.fetch(`${SERVER}/api/projects/sample`);
    expect(window.__pinpoint!.requests()).toEqual([]);
  });

  it("records errors, and the app's console.error still prints", () => {
    const printed = vi.fn();
    console.error = printed;
    startPinpoint({ project: "sample", server: SERVER });
    console.error("Could not load", { id: 3 });
    window.dispatchEvent(new ErrorEvent("error", { message: "x is not defined", filename: "http://localhost:3461/app.js", lineno: 4, colno: 9 }));
    expect(printed).toHaveBeenCalledWith("Could not load", { id: 3 });
    expect(window.__pinpoint!.errors()).toEqual([
      expect.objectContaining({ kind: "console", message: 'Could not load {"id":3}' }),
      expect.objectContaining({ kind: "error", message: "x is not defined", source: "http://localhost:3461/app.js:4:9" }),
    ]);
  });

  it("records clicks on stamped elements as steps, and marks the one that wrote", async () => {
    window.fetch = vi.fn(() => Promise.resolve(new Response("{}")));
    document.body.innerHTML = `
      <button data-pp="src/orders/row.tsx:12:4">Open</button>
      <button data-pp="src/orders/row.tsx:12:4" aria-label="Refund order 1042">R</button>
      <div data-pinpoint-ui><button data-pp="x.tsx:1:0">Pinpoint's own</button></div>`;
    startPinpoint({ project: "sample", server: SERVER });
    const [open, refund, ours] = [...document.querySelectorAll("button")];
    open!.click();
    ours!.click();
    refund!.addEventListener("click", () => void window.fetch("/api/orders/1042/refund", { method: "POST" }));
    refund!.click();
    const steps = window.__pinpoint!.steps();
    expect(steps).toHaveLength(2);
    expect(steps[0]).toMatchObject({ kind: "click", pp_id: "src/orders/row.tsx:12:4", index: 0, name: "Open", path: "/orders?pp=1", wrote: false });
    expect(steps[1]).toMatchObject({ index: 1, name: "Refund order 1042", wrote: true });
  });

  it("names a step with a space between the words of separate elements", () => {
    document.body.innerHTML = `<div data-pp="src/card.tsx:20:4"><h2>Sales by month</h2><p>Dec 2025 to Nov 2026</p><span>Refunds</span></div>`;
    expect(shortName(document.querySelector("div")!)).toBe("Sales by month Dec 2025 to Nov 2026 Ref…");
  });

  it("asks every WebGL canvas made from now on to keep its drawing", () => {
    const seen: unknown[] = [];
    HTMLCanvasElement.prototype.getContext = function (_type: string, options?: unknown) {
      seen.push(options);
      return null;
    } as typeof HTMLCanvasElement.prototype.getContext;
    startPinpoint({ project: "sample", server: SERVER });
    document.createElement("canvas").getContext("webgl2", { antialias: true });
    document.createElement("canvas").getContext("2d");
    expect(seen).toEqual([{ antialias: true, preserveDrawingBuffer: true }, undefined]);
  });

  it("keeps the app's context short and plain", () => {
    startPinpoint({ project: "sample", server: SERVER });
    const hub = window.__pinpoint!;
    hub.setContext({ store: "main", note: "x".repeat(300) });
    hub.setContext(Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`k${i}`, i])));
    const context = hub.context();
    expect(Object.keys(context)).toHaveLength(20);
    expect((context.note as string).length).toBe(200);
  });

  it("never throws into the app, even when the page itself is broken", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => startPinpoint({ project: "sample", server: SERVER })).not.toThrow();
    expect(window.__pinpoint).toBeDefined();
    vi.restoreAllMocks();
  });
});

describe("the ring buffer", () => {
  it("keeps only the newest entries", () => {
    const buffer = ringBuffer<{ n: number }>(3);
    for (let n = 1; n <= 5; n++) buffer.push({ n });
    expect(buffer.list()).toEqual([{ n: 3 }, { n: 4 }, { n: 5 }]);
    expect(buffer.last()).toEqual({ n: 5 });
  });
});
