// @vitest-environment jsdom
// Your colours (D-180): light or dark and your own main colour, kept with you on the server so the
// inbox and the widget follow one choice. The server's copy is put on the page when the inbox opens;
// the dialog shows both themes as they will look, says when a colour was moved to stay readable,
// checks a written colour as it is typed, saves, and resets to Pinpoint's own.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { accentVariables, appearanceVariables, readableAccent, tintColours } from "@pinpointjs/shared/appearance";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../app/app";
import { ACCENT_KEY, THEME_KEY, TINT_KEY } from "../lib/appearance";
import { HintProvider } from "../ui/hint";
import { ADA, fakeServer, openAt, refusal, type Reply } from "./fake-server";

const root = document.documentElement;
const accentOnPage = () => root.style.getPropertyValue("--accent");

function start(appearance: unknown, put: Reply | ((body: unknown) => Reply) = (body) => ({ body })) {
  const server = fakeServer({
    "GET /api/auth/state": { body: { mode: "team", person: ADA, needs_setup: false, ...(appearance ? { appearance } : {}) } },
    "GET /api/projects": { body: { sole_owner: false, items: [] } },
    "PUT /api/me/appearance": put,
  });
  openAt("/inbox");
  render(
    <HintProvider>
      <App />
    </HintProvider>,
  );
  return server;
}

async function openDialog() {
  await userEvent.click(await screen.findByRole("button", { name: "Ada Lovelace: account menu" }));
  await userEvent.click(await screen.findByRole("menuitem", { name: "Your colours…" }));
  return screen.findByRole("dialog", { name: "Your colours" });
}

beforeEach(() => {
  localStorage.clear();
  root.removeAttribute("data-theme");
  root.removeAttribute("style");
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("your colours, kept on the server (D-180)", () => {
  it("puts the server's copy on the page when the inbox opens, over this browser's", async () => {
    localStorage.setItem(THEME_KEY, "light");
    start({ theme: "dark", accent: "#0f766e" });
    await screen.findByRole("button", { name: "Ada Lovelace: account menu" });
    expect(root.getAttribute("data-theme")).toBe("dark");
    expect(accentOnPage()).toBe(accentVariables("#0f766e")!.accent);
    expect(root.style.getPropertyValue("--accent-ink")).toBe("light-dark(#ffffff, #0b1220)");
    // Kept for the next visit's first paint.
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    expect(JSON.parse(localStorage.getItem(ACCENT_KEY)!)).toEqual(accentVariables("#0f766e"));
  });

  it("is Pinpoint's own when the person has none", async () => {
    root.style.setProperty("--accent", "light-dark(#000000, #ffffff)");
    start({ theme: "computer", accent: null });
    await screen.findByRole("button", { name: "Ada Lovelace: account menu" });
    expect(accentOnPage()).toBe("");
    expect(root.hasAttribute("data-theme")).toBe(false);
  });

  it("leaves the page's own colours alone with a colour but the page not in it, so menus and tabs keep their backgrounds", async () => {
    // Left over from the page in the colour, switched off since.
    root.style.setProperty("--panel", "light-dark(#000000, #ffffff)");
    start({ theme: "light", accent: "#0f766e", tint: false });
    await screen.findByRole("button", { name: "Ada Lovelace: account menu" });
    expect(accentOnPage()).toBe(accentVariables("#0f766e")!.accent);
    for (const name of ["page", "panel", "field", "line", "ink", "soft"]) expect(root.style.getPropertyValue(`--${name}`)).toBe("");
  });

  it("saves a theme chosen in the account menu with the person", async () => {
    const server = start({ theme: "computer", accent: "#7c3aed" });
    await userEvent.click(await screen.findByRole("button", { name: "Ada Lovelace: account menu" }));
    await userEvent.click(await screen.findByRole("menuitemradio", { name: "Dark" }));
    await waitFor(() => expect(server.calls.filter((c) => c.method === "PUT")).toEqual([{ method: "PUT", path: "/api/me/appearance", body: { theme: "dark", accent: "#7c3aed" } }]));
    expect(root.getAttribute("data-theme")).toBe("dark");
  });
});

describe("the Your colours dialog", () => {
  it("shows the saved choice, and both themes as they will look with Pinpoint's own blue", async () => {
    start({ theme: "computer", accent: null });
    const box = await openDialog();
    expect(within(box).getByRole("radio", { name: "Like this computer" }).getAttribute("aria-checked")).toBe("true");
    expect(within(box).getByRole("radio", { name: "Pinpoint blue" }).getAttribute("aria-checked")).toBe("true");
    expect((within(box).getByLabelText("Or write it") as HTMLInputElement).value).toBe("#2f5bd3");
    const previews = within(box).getAllByRole("figure");
    expect(previews.map((p) => p.getAttribute("aria-label"))).toEqual(["Light: how it will look", "Dark: how it will look"]);
    expect(previews.map((p) => p.style.colorScheme)).toEqual(["light", "dark"]);
    expect(previews.map((p) => p.style.getPropertyValue("--accent"))).toEqual(["#2f5bd3", "#7c9cff"]);
    for (const p of previews) expect(within(p).getByText(/readable \(at least 4\.5:1 needed\)/)).toBeTruthy();
    expect(within(box).queryByText(/Made (darker|lighter)/)).toBeNull();
    expect(within(box).getByRole("button", { name: "Save" }).hasAttribute("disabled")).toBe(true);
    expect(within(box).getByRole("button", { name: "Reset to default" }).hasAttribute("disabled")).toBe(true);
  });

  it("shows a pale colour made readable in each theme, saying so, and saves the colour as chosen", async () => {
    const server = start({ theme: "computer", accent: null });
    const box = await openDialog();
    const field = within(box).getByLabelText("Or write it");
    await userEvent.clear(field);
    await userEvent.type(field, "#FFEB3B");
    const { light, dark } = readableAccent("#ffeb3b");
    const [lightPreview, darkPreview] = within(box).getAllByRole("figure");
    expect(lightPreview!.style.getPropertyValue("--accent")).toBe(light.accent);
    expect(within(lightPreview!).getByText(/Made darker here so words on it and around it can be read/)).toBeTruthy();
    expect(within(lightPreview!).getByText(light.accent)).toBeTruthy();
    expect(within(lightPreview!).getByText(`${light.ratio.toFixed(1)}:1`)).toBeTruthy();
    expect(darkPreview!.style.getPropertyValue("--accent")).toBe(dark.accent);
    // Nothing changes on the page until Save.
    expect(accentOnPage()).toBe("");
    await userEvent.click(within(box).getByRole("radio", { name: "Dark" }));
    await userEvent.click(within(box).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(server.calls.filter((c) => c.method === "PUT").map((c) => c.body)).toEqual([{ theme: "dark", accent: "#ffeb3b", tint: false }]);
    expect(accentOnPage()).toBe(accentVariables("#ffeb3b")!.accent);
    expect(root.getAttribute("data-theme")).toBe("dark");
  });

  it("checks a written colour as it is typed, and will not save a half-written one", async () => {
    start({ theme: "computer", accent: null });
    const box = await openDialog();
    await userEvent.click(within(box).getByRole("radio", { name: "Green" }));
    const field = within(box).getByLabelText("Or write it");
    await userEvent.clear(field);
    await userEvent.type(field, "#12");
    expect(within(box).getByRole("alert").textContent).toBe("Write # and six hexadecimal digits, as #2f5bd3.");
    expect(within(box).getByRole("button", { name: "Save" }).hasAttribute("disabled")).toBe(true);
    await userEvent.type(field, "3456");
    expect(within(box).queryByRole("alert")).toBeNull();
    expect(within(box).getByRole("button", { name: "Save" }).hasAttribute("disabled")).toBe(false);
  });

  it("colours the page too when switched on: shown in the previews, saved, and on the page at once (D-183)", async () => {
    const server = start({ theme: "light", accent: "#0f766e" });
    const box = await openDialog();
    const light = within(box).getByRole("figure", { name: "Light: how it will look" });
    expect(light.style.getPropertyValue("--page")).toBe("");
    await userEvent.click(within(box).getByRole("checkbox", { name: /Colour the page too/ }));
    expect(light.style.getPropertyValue("--page")).toBe(tintColours("#0f766e").light.page);
    expect(within(box).getByRole("figure", { name: "Dark: how it will look" }).style.getPropertyValue("--ink")).toBe(tintColours("#0f766e").dark.ink);
    await userEvent.click(within(box).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(server.calls.filter((c) => c.method === "PUT").map((c) => c.body)).toEqual([{ theme: "light", accent: "#0f766e", tint: true }]);
    const vars = appearanceVariables("#0f766e", true)!;
    expect(root.style.getPropertyValue("--page")).toBe(vars.page);
    expect(root.style.getPropertyValue("--ink")).toBe(vars.ink);
    expect(accentOnPage()).toBe(vars.accent);
    expect(localStorage.getItem(TINT_KEY)).toBe("on");
  });

  it("picks from the colours offered, and resets to the default", async () => {
    const server = start({ theme: "light", accent: "#be123c", tint: true });
    const box = await openDialog();
    expect(within(box).getByRole("radio", { name: "Red" }).getAttribute("aria-checked")).toBe("true");
    expect((within(box).getByRole("checkbox", { name: /Colour the page too/ }) as HTMLInputElement).checked).toBe(true);
    await userEvent.click(within(box).getByRole("radio", { name: "Teal" }));
    expect((within(box).getByLabelText("Or write it") as HTMLInputElement).value).toBe("#0f766e");
    await userEvent.click(within(box).getByRole("button", { name: "Reset to default" }));
    expect(within(box).getByRole("radio", { name: "Pinpoint blue" }).getAttribute("aria-checked")).toBe("true");
    expect(within(box).getByRole("radio", { name: "Like this computer" }).getAttribute("aria-checked")).toBe("true");
    expect((within(box).getByRole("checkbox", { name: /Colour the page too/ }) as HTMLInputElement).checked).toBe(false);
    await userEvent.click(within(box).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(server.calls.filter((c) => c.method === "PUT").map((c) => c.body)).toEqual([{ theme: "computer", accent: null, tint: false }]);
    expect(accentOnPage()).toBe("");
    expect(root.style.getPropertyValue("--page")).toBe("");
    expect(localStorage.getItem(TINT_KEY)).toBeNull();
    expect(localStorage.getItem(ACCENT_KEY)).toBeNull();
  });

  it("says when saving failed, keeping the colours in this browser", async () => {
    start({ theme: "computer", accent: null }, refusal(500, "server_error", "Something went wrong on the Pinpoint server."));
    const box = await openDialog();
    await userEvent.click(within(box).getByRole("radio", { name: "Purple" }));
    await userEvent.click(within(box).getByRole("button", { name: "Save" }));
    const alert = await within(box).findByText(/were not saved with you/);
    expect(alert.textContent).toMatch(/Something went wrong on the Pinpoint server/);
    expect(accentOnPage()).toBe(accentVariables("#7c3aed")!.accent);
  });
});

describe("the first paint", () => {
  it("puts the kept colours on the page before it draws, and only Pinpoint's own names", () => {
    const script = readFileSync(join(__dirname, "..", "..", "public", "theme.js"), "utf8");
    localStorage.setItem(ACCENT_KEY, JSON.stringify({ ...appearanceVariables("#0f766e", true), "danger": "red", "accent;x": "y", "pagex": "red" }));
    new Function(script)();
    expect(accentOnPage()).toBe(accentVariables("#0f766e")!.accent);
    expect(root.style.getPropertyValue("--page")).toBe(appearanceVariables("#0f766e", true)!.page);
    expect(root.style.getPropertyValue("--danger")).toBe("");
    expect(root.style.getPropertyValue("--pagex")).toBe("");
    localStorage.setItem(ACCENT_KEY, "{broken");
    expect(() => new Function(script)()).not.toThrow();
  });
});
