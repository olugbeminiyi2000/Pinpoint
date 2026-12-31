// A person's appearance (D-180): light or dark, and their main colour, kept on the server with them
// so the inbox and the widget follow one choice. The server's copy wins when the inbox opens; this
// browser keeps a copy too, so the next visit draws in the right colours before the server answers
// (public/theme.js reads it). A change shows at once and is saved.
import { appearanceSchema, DEFAULT_APPEARANCE, type Appearance } from "@pinpointjs/shared/account";
import { appearanceVariables, TINTED } from "@pinpointjs/shared/appearance";
import { useSyncExternalStore } from "react";
import { request } from "./api";

export const THEME_KEY = "pinpoint:theme";
export const ACCENT_KEY = "pinpoint:accent"; // the chosen colour's variables, as JSON
export const TINT_KEY = "pinpoint:tint"; // the page in the colour too (D-183)
const ACCENT_NAMES = ["accent", "accent-strong", "accent-ink", "accent-soft", "accent-tint", "accent-ring", "accent-pale", ...TINTED.map(([name]) => name)];

function kept(): Appearance {
  try {
    const theme = localStorage.getItem(THEME_KEY);
    const accent = localStorage.getItem(`${ACCENT_KEY}:chosen`);
    return appearanceSchema.parse({ theme: theme === "light" || theme === "dark" ? theme : "computer", accent: accent ?? null, tint: localStorage.getItem(TINT_KEY) === "on" });
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

// Draws the page in it: the theme on the page's root, the colour as style variables there.
export function show(appearance: Appearance) {
  const root = document.documentElement;
  if (appearance.theme === "computer") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", appearance.theme);
  const vars = appearanceVariables(appearance.accent, appearance.tint === true);
  // Only the names the appearance gives: a colour without the page in it gives no page colours, and
  // setting one to nothing would leave it empty, so menus and tabs would lose their backgrounds.
  for (const name of ACCENT_NAMES) {
    const value = vars?.[name];
    if (value) root.style.setProperty(`--${name}`, value);
    else root.style.removeProperty(`--${name}`);
  }
  try {
    if (appearance.theme === "computer") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, appearance.theme);
    if (vars) localStorage.setItem(ACCENT_KEY, JSON.stringify(vars));
    else localStorage.removeItem(ACCENT_KEY);
    if (appearance.accent) localStorage.setItem(`${ACCENT_KEY}:chosen`, appearance.accent);
    else localStorage.removeItem(`${ACCENT_KEY}:chosen`);
    if (appearance.tint) localStorage.setItem(TINT_KEY, "on");
    else localStorage.removeItem(TINT_KEY);
  } catch {
    // Storage switched off: the server's copy is used on the next visit.
  }
}

let current: Appearance = typeof localStorage === "undefined" ? DEFAULT_APPEARANCE : kept();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listen) => listen());

function set(next: Appearance) {
  current = next;
  show(next);
  tell();
}

// The server's copy, when the inbox opens or someone signs in.
export function takeAppearance(appearance: Appearance | undefined) {
  set(appearance ?? kept());
}

// Changed here: shown at once and kept in this browser, then saved with the person; the saved one
// comes back. When saving fails it stays in this browser, and the caller says so.
export async function saveAppearance(next: Appearance): Promise<void> {
  set(next);
  set(await request("PUT", "/api/me/appearance", appearanceSchema, "Saving your colours", next));
}

function subscribe(listen: () => void) {
  listeners.add(listen);
  // Changed in another tab: follow it.
  const heard = (event: StorageEvent) => {
    if (event.key === THEME_KEY || event.key === `${ACCENT_KEY}:chosen` || event.key === TINT_KEY || event.key === null) {
      current = kept();
      show(current);
      tell();
    }
  };
  window.addEventListener("storage", heard);
  return () => {
    listeners.delete(listen);
    window.removeEventListener("storage", heard);
  };
}

export function useAppearance(): Appearance {
  return useSyncExternalStore(subscribe, () => current);
}
