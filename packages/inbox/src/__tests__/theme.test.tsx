// @vitest-environment jsdom
// Light and dark (D-159): the account menu's choice, kept in this browser, put on the page at once,
// followed from other tabs, and set before the page draws by public/theme.js. Every colour lives
// in the tokens, written once for both themes.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../app/app";
import { readTheme, THEME_KEY } from "../lib/theme";
import { HintProvider } from "../ui/hint";
import { ADA, fakeServer, openAt } from "./fake-server";

const ROOT = join(__dirname, "..", "..");
const SRC = join(ROOT, "src");

function show() {
  return render(
    <HintProvider>
      <App />
    </HintProvider>,
  );
}

async function openMenu() {
  fakeServer({
    "GET /api/auth/state": { body: { mode: "team", person: ADA, needs_setup: false } },
    "GET /api/projects": { body: { sole_owner: false, items: [] } },
  });
  openAt("/inbox");
  show();
  await userEvent.click(await screen.findByRole("button", { name: "Ada Lovelace: account menu" }));
  return screen.findByRole("menu");
}

const theme = () => document.documentElement.getAttribute("data-theme");

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the theme choice in the account menu", () => {
  it("follows the computer until a choice is made", async () => {
    const menu = await openMenu();
    expect(within(menu).getByText("Theme")).toBeTruthy();
    const computer = within(menu).getByRole("menuitemradio", { name: "Like this computer" });
    expect(computer.getAttribute("aria-checked")).toBe("true");
    expect(within(menu).getByRole("menuitemradio", { name: "Light" }).getAttribute("aria-checked")).toBe("false");
    expect(within(menu).getByRole("menuitemradio", { name: "Dark" }).getAttribute("aria-checked")).toBe("false");
    expect(theme()).toBeNull();
  });

  it("puts dark on the page at once, keeps it, and leaves the menu open to see it", async () => {
    const menu = await openMenu();
    await userEvent.click(within(menu).getByRole("menuitemradio", { name: "Dark" }));
    expect(theme()).toBe("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    expect(screen.getByRole("menu")).toBe(menu);
    expect(within(menu).getByRole("menuitemradio", { name: "Dark" }).getAttribute("aria-checked")).toBe("true");
    await userEvent.click(within(menu).getByRole("menuitemradio", { name: "Light" }));
    expect(theme()).toBe("light");
    expect(localStorage.getItem(THEME_KEY)).toBe("light");
  });

  it("going back to the computer's choice forgets the kept one", async () => {
    localStorage.setItem(THEME_KEY, "dark");
    document.documentElement.setAttribute("data-theme", "dark");
    const menu = await openMenu();
    expect(within(menu).getByRole("menuitemradio", { name: "Dark" }).getAttribute("aria-checked")).toBe("true");
    await userEvent.click(within(menu).getByRole("menuitemradio", { name: "Like this computer" }));
    expect(theme()).toBeNull();
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it("follows a choice made in another tab", async () => {
    const menu = await openMenu();
    localStorage.setItem(THEME_KEY, "dark");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: THEME_KEY, newValue: "dark" }));
    });
    expect(theme()).toBe("dark");
    expect(within(menu).getByRole("menuitemradio", { name: "Dark" }).getAttribute("aria-checked")).toBe("true");
    // Another key changing leaves it alone.
    localStorage.setItem(THEME_KEY, "light");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "something-else", newValue: "x" }));
    });
    expect(theme()).toBe("dark");
    // All storage cleared in another tab: back to the computer's.
    localStorage.clear();
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    expect(theme()).toBeNull();
  });
});

describe("the kept choice", () => {
  it("reads only light or dark; anything else, or no storage, is the computer's", () => {
    expect(readTheme()).toBe("computer");
    localStorage.setItem(THEME_KEY, "dark");
    expect(readTheme()).toBe("dark");
    localStorage.setItem(THEME_KEY, "purple");
    expect(readTheme()).toBe("computer");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage is off");
    });
    expect(readTheme()).toBe("computer");
    vi.restoreAllMocks();
  });

  it("is put on the page before it draws, by a script the page loads first", () => {
    const page = readFileSync(join(ROOT, "index.html"), "utf8");
    const head = page.slice(0, page.indexOf("</head>"));
    expect(head).toContain('<meta name="color-scheme" content="light dark" />');
    expect(head).toContain('<script src="/inbox/theme.js"></script>');
    // The tab icon (D-181), a file beside the page that the server serves by name.
    expect(head).toContain('<link rel="icon" href="/inbox/icon.svg" type="image/svg+xml" />');
    expect(readFileSync(join(ROOT, "public", "icon.svg"), "utf8")).toMatch(/^<svg [^>]*viewBox="0 0 32 32"/);
    expect(head.indexOf("theme.js")).toBeLessThan(head.indexOf("type=\"module\"") === -1 ? Infinity : head.indexOf("type=\"module\""));
    const script = readFileSync(join(ROOT, "public", "theme.js"), "utf8");
    const run = () => new Function(script)();
    run();
    expect(theme()).toBeNull();
    localStorage.setItem(THEME_KEY, "dark");
    run();
    expect(theme()).toBe("dark");
    document.documentElement.removeAttribute("data-theme");
    localStorage.setItem(THEME_KEY, "<b>");
    run();
    expect(theme()).toBeNull();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage is off");
    });
    expect(run).not.toThrow();
    vi.restoreAllMocks();
  });
});

describe("the colours", () => {
  const tokens = readFileSync(join(SRC, "ui", "styles", "tokens.css"), "utf8");

  it("are each written once for both themes, and a person's choice wins over the computer's", () => {
    expect(tokens).toMatch(/:root\s*\{[^}]*color-scheme:\s*light dark;/);
    expect(tokens).toMatch(/:root\[data-theme="light"\]\s*\{\s*color-scheme:\s*light;\s*\}/);
    expect(tokens).toMatch(/:root\[data-theme="dark"\]\s*\{\s*color-scheme:\s*dark;\s*\}/);
    // Every colour token has a light and a dark value.
    const colours = [...tokens.matchAll(/^\s*(--[a-z-]+):\s*(.+);$/gm)].filter(([, , value]) => /#[0-9a-f]{3,8}\b|rgba?\(/i.test(value ?? ""));
    expect(colours.length).toBeGreaterThan(30);
    for (const [, name, value] of colours) expect(value, name).toMatch(/light-dark\(/);
  });

  it("live in the tokens: other styles use no colour of their own but the brand's blue pictures", () => {
    // The brand's tiles, art and sign-in side are white on fixed blues, the same in both themes.
    const BRAND = /^(\.account-|\.scene-|\.project-tile|\.project-shade-|\.welcome-art|[\d%, ]+$)/;
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (name.endsWith(".css") && name !== "tokens.css") files.push(path);
      }
    };
    walk(SRC);
    expect(files.length).toBeGreaterThan(10);
    const own: string[] = [];
    for (const file of files) {
      const css = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const name = (selector ?? "").trim().replace(/\s+/g, " ");
        if (/#[0-9a-f]{3,8}\b|rgba?\(/i.test(body ?? "") && !BRAND.test(name)) own.push(`${file}: ${name}`);
      }
    }
    expect(own).toEqual([]);
  });

  it("are the computer's own in high contrast, with focus and chosen things outlined", () => {
    const base = readFileSync(join(SRC, "ui", "styles", "base.css"), "utf8");
    const contrast = base.slice(base.indexOf("@media (forced-colors: active)"));
    expect(contrast.length).toBeGreaterThan(30);
    expect(contrast).toMatch(/:focus-visible\s*\{\s*outline-color:\s*Highlight;/);
    for (const chosen of [".field-input:focus", ".search-box:focus-within", ".card-chosen", ".line-chosen", ".tab[data-active]", ".menu-item[data-highlighted]"])
      expect(contrast).toContain(chosen);
    expect(contrast).toMatch(/\.standing-part,\s*\.standing-dot,\s*\.board-dot\s*\{\s*forced-color-adjust:\s*none;/);
  });
});
