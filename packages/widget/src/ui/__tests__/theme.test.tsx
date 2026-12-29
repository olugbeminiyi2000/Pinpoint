// @vitest-environment jsdom
// The widget's colours (D-159): like this computer, or light or dark as chosen in Help, kept in
// this browser and put on the widget's outer box before it first draws. Marks on the app's own page
// keep one look; high contrast hands the colours to the computer.
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PinpointHub } from "@pinpointjs/loader";
import { COLOURS, WIDGET_CSS } from "../../isolation/styles";
import { mountWidget } from "../../index";
import type { ApiClient } from "../../send/api-client";
import type { Outbox } from "../../send/outbox";
import { App } from "../app";
import { HelpPanel } from "../tips";
import { applyColours, applyTheme, readColours, readTheme, saveTheme, THEME_CHOICES, THEME_KEY } from "../theme";

let root: HTMLElement;
beforeEach(() => {
  localStorage.clear();
  root = document.createElement("div");
  root.className = "pp";
  document.body.append(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const hub = (): PinpointHub => ({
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
  asked: true,
});
const never = () => new Promise(() => {});
const draw = (more: Partial<ApiClient> = {}) => {
  const api = { project: never, pins: never, permissions: never, access: never, saveAppearance: vi.fn(() => Promise.resolve()), ...more } as unknown as ApiClient;
  const outbox = { send: vi.fn() } as unknown as Outbox;
  render(<App hub={hub()} win={window} api={api} outbox={outbox} ours={(node) => node instanceof Node && root.contains(node)} onTurnOff={vi.fn()} box={root} />, root);
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
const pressed = () => [...root.querySelectorAll<HTMLButtonElement>(".help-theme button")].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent);
const choose = (words: string) =>
  act(() => {
    [...root.querySelectorAll<HTMLButtonElement>(".help-theme button")].find((b) => b.textContent === words)!.click();
  });

describe("the kept choice", () => {
  it("reads only light or dark; anything else, or no storage, is the computer's", () => {
    expect(readTheme(window)).toBe("computer");
    localStorage.setItem(THEME_KEY, "dark");
    expect(readTheme(window)).toBe("dark");
    localStorage.setItem(THEME_KEY, "light");
    expect(readTheme(window)).toBe("light");
    localStorage.setItem(THEME_KEY, "blue");
    expect(readTheme(window)).toBe("computer");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("off");
    });
    expect(readTheme(window)).toBe("computer");
  });

  it("is kept for light and dark, forgotten for the computer's, and never fails when storage is off", () => {
    saveTheme(window, "dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    saveTheme(window, "computer");
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("off");
    });
    expect(() => saveTheme(window, "light")).not.toThrow();
  });

  it("is put on the box, and taken off for the computer's", () => {
    applyTheme(root, "light");
    expect(root.getAttribute("data-theme")).toBe("light");
    applyTheme(root, "computer");
    expect(root.hasAttribute("data-theme")).toBe(false);
  });
});

describe("choosing in Help", () => {
  it("offers the three choices, with the current one pressed", () => {
    const onChoose = vi.fn();
    render(<HelpPanel showTips bottom={60} onShowTips={vi.fn()} onClose={vi.fn()} theme={{ choice: "dark", onChoose }} />, root);
    const group = root.querySelector(".help-theme [role=group]")!;
    expect(root.querySelector(`#${group.getAttribute("aria-labelledby")}`)?.textContent).toBe("Colours");
    expect([...group.querySelectorAll("button")].map((b) => b.textContent)).toEqual(THEME_CHOICES.map((c) => c.words));
    expect(THEME_CHOICES.map((c) => c.words)).toEqual(["Like this computer", "Light", "Dark"]);
    expect(pressed()).toEqual(["Dark"]);
    choose("Light");
    expect(onChoose).toHaveBeenCalledWith("light");
  });

  it("is left out where no choice is given", () => {
    render(<HelpPanel showTips bottom={60} onShowTips={vi.fn()} onClose={vi.fn()} />, root);
    expect(root.querySelector(".help-theme")).toBeNull();
  });

  it("changes the widget at once and keeps the choice; the computer's forgets it", async () => {
    draw();
    await settle();
    expect(root.hasAttribute("data-theme")).toBe(false);
    act(() => root.querySelector<HTMLButtonElement>('[aria-label="How to use Pinpoint"]')!.click());
    expect(pressed()).toEqual(["Like this computer"]);
    choose("Dark");
    expect(root.getAttribute("data-theme")).toBe("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    expect(pressed()).toEqual(["Dark"]);
    choose("Like this computer");
    expect(root.hasAttribute("data-theme")).toBe(false);
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it("a kept choice is on the box from the first draw", () => {
    localStorage.setItem(THEME_KEY, "dark");
    draw();
    // No waiting: set before the browser paints.
    expect(root.getAttribute("data-theme")).toBe("dark");
  });

  it("the widget on a page puts the kept choice on its own box", () => {
    localStorage.setItem(THEME_KEY, "light");
    vi.stubGlobal("fetch", vi.fn(never));
    const win = window as Window & typeof globalThis;
    win.__pinpoint = hub();
    try {
      expect(mountWidget(win)).toBe(true);
      const box = document.querySelector("pinpoint-widget")!.shadowRoot!.querySelector(".pp")!;
      expect(box.getAttribute("data-theme")).toBe("light");
    } finally {
      win.__pinpointWidget?.destroy();
      delete win.__pinpoint;
    }
  });
});

describe("the colours", () => {
  it("each have a light and a dark value, and a browser without light-dark() gets the light ones", () => {
    expect(COLOURS.length).toBeGreaterThan(15);
    for (const [name, light, dark] of COLOURS) {
      expect(light, name).not.toBe("");
      expect(dark, name).not.toBe(light);
      // The plain light value first, then both, only where the browser understands it.
      expect(WIDGET_CSS).toContain(`--pp-${name}: ${light};`);
      expect(WIDGET_CSS).toContain(`--pp-${name}: light-dark(${light}, ${dark});`);
    }
    const [first, firstLight] = COLOURS[0]!;
    const supports = WIDGET_CSS.indexOf("@supports (color: light-dark(#000, #fff)) { .pp {");
    expect(supports).toBeGreaterThan(WIDGET_CSS.indexOf(`--pp-${first}: ${firstLight};`));
    expect(WIDGET_CSS.slice(supports)).toContain(`--pp-${first}: light-dark(`);
    expect(WIDGET_CSS).toMatch(/color-scheme: light dark;/);
    expect(WIDGET_CSS).toContain('.pp[data-theme="light"] { color-scheme: light; }');
    expect(WIDGET_CSS).toContain('.pp[data-theme="dark"] { color-scheme: dark; }');
  });

  it("the widget's own panels use only the themed colours; marks on the page keep one look", () => {
    // Raw colours stay only where they are fixed on purpose: the page marks' own variables, the
    // pins' standing colours and white numbers, the mark's flash and its tint when chosen.
    const FIXED = /^(\.pp$|\.pin(\.chosen)?$|\.pin-dot$|\.outline\.locked$|@keyframes pp-flash)/;
    const css = WIDGET_CSS.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@supports[^{]*\{ \.pp \{[^}]*\} \}/, "");
    const own: string[] = [];
    for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const name = (selector ?? "").trim();
      if (/#[0-9a-f]{3,8}\b|rgba?\(/i.test(body ?? "") && !FIXED.test(name) && !/^\d|^\d+%/.test(name)) own.push(name);
    }
    expect(own).toEqual([]);
    for (const mark of [".outline {", ".label {", ".flash {"]) {
      const rule = WIDGET_CSS.slice(WIDGET_CSS.indexOf(mark), WIDGET_CSS.indexOf("}", WIDGET_CSS.indexOf(mark)));
      expect(rule, mark).toContain("var(--pp-mark");
      expect(rule, mark).not.toContain("var(--pp-accent");
    }
    expect(WIDGET_CSS).toContain("--pp-mark: #2f5bd3;");
    expect(COLOURS.some(([name]) => name === "mark")).toBe(false);
  });

  it("in high contrast, the marks and standings keep their colours and chosen things are outlined", () => {
    const contrast = WIDGET_CSS.slice(WIDGET_CSS.indexOf("@media (forced-colors: active)"));
    expect(contrast.length).toBeGreaterThan(30);
    expect(contrast).toMatch(/\.outline, \.label, \.flash, \.pin, \.pin-dot, \.pins-status \{ forced-color-adjust: none; \}/);
    for (const chosen of [".menu-item:focus-visible", ".pins-line:focus-visible", '.kinds button[aria-pressed="true"]', ".folded.on .fold-button"])
      expect(contrast).toContain(chosen);
    expect(contrast).toContain("outline: 2px solid Highlight;");
  });
});

describe("the person's appearance from the server (D-180)", () => {
  const COLOURS_SENT = { accent: "light-dark(#0f766e, #2dd4bf)", "accent-strong": "light-dark(#0a524c, #5eead4)", "accent-ink": "light-dark(#ffffff, #0b1220)", "accent-soft": "light-dark(rgba(15, 118, 110, 0.1), rgba(45, 212, 191, 0.16))", "accent-pale": "light-dark(#dbeeec, #1f3b3d)" };
  // jsdom reads no light-dark(): a browser that does is stood in for.
  beforeEach(() => vi.stubGlobal("CSS", { supports: (_: string, value: string) => value.startsWith("light-dark(") }));
  const theirs = (theme: "computer" | "light" | "dark", colours: Record<string, string> | null, accent: string | null = "#0f766e") => ({
    access: () => Promise.resolve({ permissions: [], extrasMost: 0, look: { theme, accent, colours } }),
  });

  it("takes their light or dark and colour, as in their inbox, and keeps them for the next page", async () => {
    localStorage.setItem(THEME_KEY, "light");
    draw(theirs("dark", COLOURS_SENT) as Partial<ApiClient>);
    await settle();
    expect(root.getAttribute("data-theme")).toBe("dark");
    expect(root.style.getPropertyValue("--pp-accent")).toBe(COLOURS_SENT.accent);
    expect(root.style.getPropertyValue("--pp-accent-ink")).toBe(COLOURS_SENT["accent-ink"]);
    // Only the widget's own colours are taken.
    expect(root.style.getPropertyValue("--pp-accent-pale")).toBe("");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    expect(readColours(window)).toEqual(COLOURS_SENT);
    // The next page draws in them before the server answers.
    render(null, root);
    root.removeAttribute("style");
    draw();
    expect(root.style.getPropertyValue("--pp-accent")).toBe(COLOURS_SENT.accent);
  });

  it("takes the page's tint for its panels, words and lines, but not the inbox's own greys (D-183)", async () => {
    const tinted = { ...COLOURS_SENT, panel: "light-dark(#ffffff, #121a1d)", field: "light-dark(#ffffff, #0b1416)", raised: "light-dark(#f6f9f9, #152021)", ink: "light-dark(#16252f, #e1ebef)", soft: "light-dark(#4f6168, #9db0b4)", line: "light-dark(#d1dddf, #2a3a3d)", sunken: "light-dark(#eef4f5, #18262a)", page: "light-dark(#f3f8f8, #091215)" };
    draw(theirs("light", tinted) as Partial<ApiClient>);
    await settle();
    for (const name of ["panel", "field", "raised", "ink", "soft", "line"]) expect(root.style.getPropertyValue(`--pp-${name}`)).toBe(tinted[name as keyof typeof tinted]);
    expect(root.style.getPropertyValue("--pp-sunken")).toBe("");
    expect(root.style.getPropertyValue("--pp-page")).toBe("");
  });

  it("goes back to Pinpoint's own blue when they have none", async () => {
    applyColours(root, COLOURS_SENT);
    localStorage.setItem("pp:colours", JSON.stringify(COLOURS_SENT));
    draw(theirs("computer", null, null) as Partial<ApiClient>);
    await settle();
    expect(root.style.getPropertyValue("--pp-accent")).toBe("");
    expect(readColours(window)).toBeNull();
    expect(root.hasAttribute("data-theme")).toBe(false);
  });

  it("saves a light or dark chosen in Help with the person, keeping their colour", async () => {
    const saveAppearance = vi.fn(() => Promise.resolve());
    draw({ ...theirs("dark", COLOURS_SENT), saveAppearance } as Partial<ApiClient>);
    await settle();
    act(() => root.querySelector<HTMLButtonElement>('[aria-label="How to use Pinpoint"]')!.click());
    choose("Light");
    expect(saveAppearance).toHaveBeenLastCalledWith("light", "#0f766e");
    expect(root.getAttribute("data-theme")).toBe("light");
  });

  it("keeps a choice made here when saving it fails, and leaves out what is not a colour", async () => {
    draw({ saveAppearance: vi.fn(() => Promise.reject(new Error("offline"))) } as Partial<ApiClient>);
    await settle();
    act(() => root.querySelector<HTMLButtonElement>('[aria-label="How to use Pinpoint"]')!.click());
    choose("Dark");
    await settle();
    expect(root.getAttribute("data-theme")).toBe("dark");
    applyColours(root, { accent: "url(https://evil.test/x.png)", "accent-ink": "light-dark(#fff, #000)" });
    expect(root.style.getPropertyValue("--pp-accent")).toBe("");
    expect(root.style.getPropertyValue("--pp-accent-ink")).toBe("light-dark(#fff, #000)");
    localStorage.setItem("pp:colours", "{not json");
    expect(readColours(window)).toBeNull();
  });
});
