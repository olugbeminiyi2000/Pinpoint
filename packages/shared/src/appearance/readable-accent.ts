// A person's own main colour (D-180), made safe to read. Whatever colour is chosen, Pinpoint works
// out a light-theme and a dark-theme version that keep words readable (WCAG 2.2, 1.4.3 and 1.4.11):
// - as words and links on every surface of that theme: 4.5:1 or more;
// - with the words drawn on it (a filled button): 4.5:1 or more.
// It keeps the colour's hue and saturation and only moves its lightness: darker for light surfaces,
// lighter for dark ones, by the least that passes. No zod here: the widget may import it.

export const DEFAULT_ACCENT = "#2f5bd3";
export const HEX_COLOUR = /^#[0-9a-f]{6}$/;

// Every surface the main colour sits on, in the inbox and the widget (tokens.css, styles.ts).
const LIGHT_SURFACES = ["#ffffff", "#f6f7f9", "#f1f3f6", "#f2f4f7", "#f8f9fb"];
const DARK_SURFACES = ["#161b25", "#0e1117", "#1c222e", "#222938", "#1a202b"];
const LIGHT_INK = "#ffffff"; // words on a filled button, light theme
const DARK_INK = "#0b1220"; // and on dark
export const READABLE = 4.5;

type Rgb = [number, number, number];

const rgbOf = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const hexOf = (rgb: Rgb): string => `#${rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;

// WCAG's relative luminance and contrast ratio.
const channel = (v: number) => {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
export const luminance = (hex: string): number => {
  const [r, g, b] = rgbOf(hex).map(channel) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

// To and from hue, saturation and lightness, each 0 to 1.
function hslOf(hex: string): [number, number, number] {
  const [r, g, b] = rgbOf(hex).map((v) => v / 255) as Rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hexOfHsl(h: number, s: number, l: number): string {
  if (s === 0) return hexOf([l * 255, l * 255, l * 255]);
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const part = (t: number) => {
    const u = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    if (u < 1 / 6) return p + (q - p) * 6 * u;
    if (u < 1 / 2) return q;
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
    return p;
  };
  return hexOf([part(h + 1 / 3) * 255, part(h) * 255, part(h - 1 / 3) * 255]);
}

const worst = (colour: string, against: readonly string[]) => Math.min(...against.map((s) => contrast(colour, s)));
const passes = (colour: string, against: readonly string[]) => worst(colour, against) >= READABLE;

// The nearest lightness that passes against every colour given, moving one way only.
function settle(hex: string, against: readonly string[], way: -1 | 1): string {
  const [h, s, l] = hslOf(hex);
  if (passes(hex, against)) return hex;
  for (let step = 1; step <= 100; step++) {
    const next = Math.min(1, Math.max(0, l + (way * step) / 100));
    const tried = hexOfHsl(h, s, next);
    if (passes(tried, against)) return tried;
    if (next === 0 || next === 1) return tried;
  }
  return hexOfHsl(h, s, way < 0 ? 0 : 1);
}

const nudge = (hex: string, by: number) => {
  const [h, s, l] = hslOf(hex);
  return hexOfHsl(h, s, Math.min(1, Math.max(0, l + by)));
};
const rgba = (hex: string, alpha: number) => `rgba(${rgbOf(hex).join(", ")}, ${alpha})`;
const mix = (hex: string, over: string, amount: number) => {
  const a = rgbOf(hex);
  const b = rgbOf(over);
  return hexOf([0, 1, 2].map((i) => a[i]! * amount + b[i]! * (1 - amount)) as Rgb);
};

export type ThemeAccent = { accent: string; strong: string; ink: string; ratio: number; changed: boolean };
export type ReadableAccent = { chosen: string; light: ThemeAccent; dark: ThemeAccent };

// The chosen colour's two readable versions, with the worst contrast each has and whether it moved.
export function readableAccent(chosen: string): ReadableAccent {
  const hex = chosen.toLowerCase();
  const light = settle(hex, [...LIGHT_SURFACES, LIGHT_INK], -1);
  const dark = settle(hex, [...DARK_SURFACES, DARK_INK], 1);
  const side = (accent: string, surfaces: string[], ink: string, strongBy: number): ThemeAccent => ({
    accent,
    strong: nudge(accent, strongBy),
    ink,
    ratio: Math.round(worst(accent, [...surfaces, ink]) * 10) / 10,
    changed: accent !== hex,
  });
  return { chosen: hex, light: side(light, LIGHT_SURFACES, LIGHT_INK, -0.12), dark: side(dark, DARK_SURFACES, DARK_INK, 0.12) };
}

// The style variables the inbox and the widget take, each light-dark(light, dark), from a chosen
// colour; null for Pinpoint's own, which their style sheets already hold. The widget prefixes --pp-.
export function accentVariables(chosen: string | null): Record<string, string> | null {
  if (chosen === null || !HEX_COLOUR.test(chosen.toLowerCase())) return null;
  const { light: l, dark: d } = readableAccent(chosen);
  const both = (a: string, b: string) => `light-dark(${a}, ${b})`;
  return {
    "accent": both(l.accent, d.accent),
    "accent-strong": both(l.strong, d.strong),
    "accent-ink": both(l.ink, d.ink),
    "accent-soft": both(rgba(l.accent, 0.1), rgba(d.accent, 0.16)),
    "accent-tint": both(rgba(l.accent, 0.16), rgba(d.accent, 0.22)),
    "accent-ring": both(rgba(l.accent, 0.35), rgba(d.accent, 0.45)),
    "accent-pale": both(mix(l.accent, "#ffffff", 0.15), mix(d.accent, "#161b25", 0.25)),
  };
}

// The page in the person's colour too (D-183), when they switch it on: every background, border and
// ink of Pinpoint's own takes a little of the colour's hue, at the same brightness or further from
// the words. Contrast depends on brightness alone (WCAG's luminance), so every pair keeps at least
// the contrast it has in Pinpoint's own colours: words 4.5:1 and more, the colours that say where a
// comment stands as readable as ever. In light, nothing is brighter than white, so white stays white.
// [name, light, dark, how much of the colour in light, in dark, which way it may move: up is lighter]
type Tinted = [name: string, light: string, dark: string, inLight: number, inDark: number, away: "surface" | "word"];
export const TINTED: readonly Tinted[] = [
  ["page", "#f6f7f9", "#0e1117", 0.14, 0.1, "surface"],
  ["panel", "#ffffff", "#161b25", 0.06, 0.1, "surface"],
  ["field", "#ffffff", "#0e1117", 0.06, 0.1, "surface"],
  ["raised", "#f8f9fb", "#1a202b", 0.1, 0.1, "surface"],
  ["sunken", "#f1f3f6", "#1c222e", 0.14, 0.12, "surface"],
  ["shimmer", "#e7eaef", "#272e3c", 0.14, 0.12, "surface"],
  ["line", "#d6dbe4", "#2f3747", 0.16, 0.14, "word"],
  ["line-soft", "#e8ebf0", "#232a37", 0.14, 0.12, "word"],
  ["line-strong", "#c2c9d6", "#48526a", 0.16, 0.14, "word"],
  ["scroll-thumb", "#cdd3dd", "#343c4c", 0.16, 0.14, "word"],
  ["scroll-thumb-hover", "#a9b1bf", "#4b5568", 0.16, 0.14, "word"],
  ["ink", "#1d2433", "#e6e9f0", 0.12, 0.06, "word"],
  ["soft", "#5b6475", "#a3abbb", 0.14, 0.1, "word"],
  ["faint", "#8a93a3", "#7a8394", 0.14, 0.1, "word"],
];

// The colour's hue mixed into Pinpoint's own, then its lightness moved until it is no closer to the
// words (a background) or to the backgrounds (a word, a border) than Pinpoint's own: in light a
// background no darker and a word no lighter; in dark the other way round.
function tinted(own: string, accent: string, amount: number, lighter: boolean): string {
  const target = luminance(own);
  const [h, s, l] = hslOf(mix(accent, own, amount));
  const far = (hex: string) => (lighter ? luminance(hex) >= target : luminance(hex) <= target);
  for (let step = 0; step <= 1000; step++) {
    const tried = hexOfHsl(h, s, Math.min(1, Math.max(0, l + ((lighter ? 1 : -1) * step) / 1000)));
    if (far(tried)) return tried;
  }
  return own;
}

export function tintColours(chosen: string): { light: Record<string, string>; dark: Record<string, string> } {
  const { light: l, dark: d } = readableAccent(chosen);
  const light: Record<string, string> = {};
  const dark: Record<string, string> = {};
  for (const [name, own, ownDark, inLight, inDark, away] of TINTED) {
    light[name] = tinted(own, l.accent, inLight, away === "surface");
    dark[name] = tinted(ownDark, d.accent, inDark, away !== "surface");
  }
  return { light, dark };
}

// All the variables for a person's appearance: the main colour's, and with `tint` the page's too.
// Null when there is nothing of their own (Pinpoint's blue, no tint).
export function appearanceVariables(chosen: string | null, tint: boolean): Record<string, string> | null {
  const colour = chosen !== null && HEX_COLOUR.test(chosen.toLowerCase()) ? chosen.toLowerCase() : null;
  if (!tint) return accentVariables(colour);
  const base = colour ?? DEFAULT_ACCENT;
  const { light, dark } = tintColours(base);
  const out: Record<string, string> = colour ? { ...accentVariables(colour) } : {};
  for (const [name] of TINTED) out[name] = `light-dark(${light[name]}, ${dark[name]})`;
  return out;
}
