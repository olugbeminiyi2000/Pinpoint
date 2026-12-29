// Light or dark (D-159), now part of the person's appearance (D-180, lib/appearance.ts): kept with
// them on the server, so the inbox and the widget follow one choice, and in this browser so the page
// is drawn right before the server answers (public/theme.js).
import { saveAppearance, THEME_KEY, useAppearance } from "./appearance";

export type ThemeChoice = "computer" | "light" | "dark";
export { THEME_KEY };

export function readTheme(): ThemeChoice {
  try {
    const kept = localStorage.getItem(THEME_KEY);
    return kept === "light" || kept === "dark" ? kept : "computer";
  } catch {
    return "computer";
  }
}

export function useTheme(): [ThemeChoice, (choice: ThemeChoice) => void] {
  const appearance = useAppearance();
  // Shown at once; a failed save keeps it in this browser (the menu has no room to say more).
  return [appearance.theme, (theme) => void saveAppearance({ ...appearance, theme }).catch(() => undefined)];
}
