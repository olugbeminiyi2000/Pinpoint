// The widget's colours (D-159): like this computer, or light or dark as the person chose in Help.
// The choice is kept in this browser for every project, like the tips switch, and put on the
// widget's outer box as data-theme, which picks the colours in isolation/styles.ts.
export type ThemeChoice = "computer" | "light" | "dark";

export const THEME_KEY = "pp:theme";

export const THEME_CHOICES: { choice: ThemeChoice; words: string }[] = [
  { choice: "computer", words: "Like this computer" },
  { choice: "light", words: "Light" },
  { choice: "dark", words: "Dark" },
];

export function readTheme(win: Window): ThemeChoice {
  try {
    const saved = win.localStorage.getItem(THEME_KEY);
    return saved === "light" || saved === "dark" ? saved : "computer";
  } catch {
    return "computer";
  }
}

export function saveTheme(win: Window, choice: ThemeChoice): void {
  try {
    if (choice === "computer") win.localStorage.removeItem(THEME_KEY);
    else win.localStorage.setItem(THEME_KEY, choice);
  } catch {
    // The browser refuses storage: the choice lasts until the page closes.
  }
}

export function applyTheme(box: HTMLElement, choice: ThemeChoice): void {
  if (choice === "computer") box.removeAttribute("data-theme");
  else box.setAttribute("data-theme", choice);
}

// The person's own colour (D-180), as the server worked it out: style variables, each a light-dark
// pair, put on the outer box over the widget's own. Kept in this browser for the next page's first
// paint; anything the browser cannot read as a colour is left out.
const COLOURS_KEY = "pp:colours";
// With the page in the colour too (D-183), its panels, fields, words and lines take the tint. Its
// sunken grey is a shade lighter than the inbox's, so it keeps its own: never less readable.
const ACCENTS = ["accent", "accent-strong", "accent-ink", "accent-soft", "panel", "field", "raised", "ink", "soft", "line"];

export function readColours(win: Window): Record<string, string> | null {
  try {
    const kept = JSON.parse(win.localStorage.getItem(COLOURS_KEY) ?? "null") as unknown;
    return kept && typeof kept === "object" ? (kept as Record<string, string>) : null;
  } catch {
    return null;
  }
}

export function saveColours(win: Window, colours: Record<string, string> | null): void {
  try {
    if (colours) win.localStorage.setItem(COLOURS_KEY, JSON.stringify(colours));
    else win.localStorage.removeItem(COLOURS_KEY);
  } catch {
    // The browser refuses storage: read again from the server on the next page.
  }
}

export function applyColours(box: HTMLElement, colours: Record<string, string> | null): void {
  for (const name of ACCENTS) {
    const value = colours?.[name];
    if (typeof value === "string" && box.ownerDocument.defaultView?.CSS?.supports("color", value)) box.style.setProperty(`--pp-${name}`, value);
    else box.style.removeProperty(`--pp-${name}`);
  }
}
