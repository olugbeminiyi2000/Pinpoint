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
  return [appearance.theme, (theme) => void saveAppearance({ ...appearance, theme }).catch(() => undefined)];
}
