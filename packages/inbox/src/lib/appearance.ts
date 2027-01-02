import { appearanceSchema, DEFAULT_APPEARANCE, type Appearance } from "@pinpointjs/shared/account";
import { appearanceVariables, TINTED } from "@pinpointjs/shared/appearance";
import { useSyncExternalStore } from "react";
import { request } from "./api";

export const THEME_KEY = "pinpoint:theme";
export const ACCENT_KEY = "pinpoint:accent";
export const TINT_KEY = "pinpoint:tint";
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

export function show(appearance: Appearance) {
  const root = document.documentElement;
  if (appearance.theme === "computer") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", appearance.theme);
  const vars = appearanceVariables(appearance.accent, appearance.tint === true);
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

export function takeAppearance(appearance: Appearance | undefined) {
  set(appearance ?? kept());
}

export async function saveAppearance(next: Appearance): Promise<void> {
  set(next);
  set(await request("PUT", "/api/me/appearance", appearanceSchema, "Saving your colours", next));
}

function subscribe(listen: () => void) {
  listeners.add(listen);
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
