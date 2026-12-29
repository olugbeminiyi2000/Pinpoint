// A chosen main colour made readable (D-180): whatever is picked, both themes keep 4.5:1 or more
// against every surface and the words drawn on it, moving only the lightness, by the least.
import { describe, expect, it } from "vitest";
import { accentVariables, appearanceVariables, contrast, DEFAULT_ACCENT, luminance, readableAccent, READABLE as USED, tintColours, TINTED } from "../appearance/readable-accent";

// WCAG 2.2 AA for words (1.4.3): written here, not read from the code under test.
const READABLE = 4.5;
import { appearanceOut, appearanceSchema } from "../account/account-schemas";

const LIGHT = ["#ffffff", "#f6f7f9", "#f1f3f6", "#f2f4f7", "#f8f9fb"];
const DARK = ["#161b25", "#0e1117", "#1c222e", "#222938", "#1a202b"];
const hue = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  if (d === 0) return 0;
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return h * 60;
};

describe("WCAG contrast", () => {
  it("draws the line where WCAG AA does", () => expect(USED).toBe(READABLE));

  it("measures as WCAG does: black on white is 21:1, a colour on itself 1:1", () => {
    expect(contrast("#000000", "#ffffff")).toBe(21);
    expect(contrast("#2f5bd3", "#2f5bd3")).toBe(1);
    expect(contrast("#ffffff", "#000000")).toBe(contrast("#000000", "#ffffff"));
    expect(Math.round(contrast("#767676", "#ffffff") * 100) / 100).toBe(4.54); // the well-known lightest grey that passes on white
    expect(luminance("#ffffff")).toBe(1);
  });
});

describe("a chosen main colour, made readable (D-180)", () => {
  // Pale, bright, dark, grey and Pinpoint's own: every one passes in both themes.
  const picks = ["#ffeb3b", "#00e5ff", "#e4572e", "#0f766e", "#7c3aed", "#111111", "#f5f5f5", "#808080", DEFAULT_ACCENT, "#ff00ff"];

  it.each(picks)("%s reads at 4.5:1 or more on every surface of both themes, and with its own words", (pick) => {
    const { light, dark } = readableAccent(pick);
    for (const surface of LIGHT) expect(contrast(light.accent, surface)).toBeGreaterThanOrEqual(READABLE);
    for (const surface of DARK) expect(contrast(dark.accent, surface)).toBeGreaterThanOrEqual(READABLE);
    expect(contrast(light.accent, light.ink)).toBeGreaterThanOrEqual(READABLE);
    expect(contrast(dark.accent, dark.ink)).toBeGreaterThanOrEqual(READABLE);
    // The hover colour reads with the words too.
    expect(contrast(light.strong, light.ink)).toBeGreaterThanOrEqual(READABLE);
    expect(contrast(dark.strong, dark.ink)).toBeGreaterThanOrEqual(READABLE);
    expect(light.ratio).toBeGreaterThanOrEqual(READABLE);
    expect(dark.ratio).toBeGreaterThanOrEqual(READABLE);
  });

  it("keeps a colour that already reads as it is, and says so", () => {
    const own = readableAccent(DEFAULT_ACCENT);
    expect([own.light.accent, own.light.changed]).toEqual([DEFAULT_ACCENT, false]);
    expect(own.dark.changed).toBe(true); // too dark to read on dark surfaces
  });

  it("moves only the lightness: darker for light surfaces, lighter for dark ones, keeping the hue", () => {
    const yellow = readableAccent("#ffeb3b");
    expect(yellow.light.changed).toBe(true);
    expect(luminance(yellow.light.accent)).toBeLessThan(luminance("#ffeb3b"));
    expect(Math.abs(hue(yellow.light.accent) - hue("#ffeb3b"))).toBeLessThan(4);
    const ink = readableAccent("#1e1b4b");
    expect(luminance(ink.dark.accent)).toBeGreaterThan(luminance("#1e1b4b"));
    expect(Math.abs(hue(ink.dark.accent) - hue("#1e1b4b"))).toBeLessThan(4);
  });

  it("moves by the least that passes: one step less would not", () => {
    // Its worst ratio sits just over the line, not far past it, in both themes.
    for (const pick of ["#ffeb3b", "#00e5ff", "#f5f5f5"]) expect(readableAccent(pick).light.ratio).toBeLessThan(READABLE + 0.4);
    for (const pick of ["#111111", "#1e1b4b", DEFAULT_ACCENT]) expect(readableAccent(pick).dark.ratio).toBeLessThan(READABLE + 0.4);
  });

  it("gives the inbox and the widget their variables as light-dark pairs; none for Pinpoint's own", () => {
    expect(accentVariables(null)).toBeNull();
    expect(accentVariables("not a colour")).toBeNull();
    const vars = accentVariables("#E4572E")!;
    expect(Object.keys(vars)).toEqual(["accent", "accent-strong", "accent-ink", "accent-soft", "accent-tint", "accent-ring", "accent-pale"]);
    const { light, dark } = readableAccent("#e4572e");
    expect(vars.accent).toBe(`light-dark(${light.accent}, ${dark.accent})`);
    expect(vars["accent-ink"]).toBe("light-dark(#ffffff, #0b1220)");
    expect(vars["accent-soft"]).toMatch(/^light-dark\(rgba\(\d+, \d+, \d+, 0\.1\), rgba\(\d+, \d+, \d+, 0\.16\)\)$/);
  });
});

describe("the appearance as sent and kept", () => {
  it("takes a theme and a colour written either way, and reads anything else kept as the default", () => {
    expect(appearanceSchema.parse({ theme: "dark", accent: "#E4572E" })).toEqual({ theme: "dark", accent: "#e4572e" });
    expect(appearanceSchema.parse({ theme: "dark", accent: null, tint: true })).toEqual({ theme: "dark", accent: null, tint: true });
    expect(appearanceSchema.safeParse({ theme: "dark", accent: null, tint: "yes" }).success).toBe(false);
    // A store may keep the tint as 1 or true (SQLite, MySQL), and anything else reads as off.
    expect(appearanceOut({ theme: null, accent: null, tint: 1 }).tint).toBe(true);
    expect(appearanceOut({ theme: null, accent: null, tint: true }).tint).toBe(true);
    expect(appearanceOut({ theme: null, accent: null, tint: 0 }).tint).toBe(false);
    expect(appearanceSchema.safeParse({ theme: "dark", accent: "#e4572" }).success).toBe(false);
    expect(appearanceSchema.safeParse({ theme: "blue", accent: null }).success).toBe(false);
    expect(appearanceOut(null)).toEqual({ theme: "computer", accent: null, tint: false });
    expect(appearanceOut({ theme: "dark", accent: "#0f766e" })).toEqual({ theme: "dark", accent: "#0f766e", tint: false });
    expect(appearanceOut({ theme: "sepia", accent: "red" })).toEqual({ theme: "computer", accent: null, tint: false });
  });
});

// Pinpoint's own colours, as tokens.css holds them: written here, not read from the code under test.
const OWN: Record<string, [string, string]> = {
  page: ["#f6f7f9", "#0e1117"], panel: ["#ffffff", "#161b25"], field: ["#ffffff", "#0e1117"], raised: ["#f8f9fb", "#1a202b"],
  sunken: ["#f1f3f6", "#1c222e"], shimmer: ["#e7eaef", "#272e3c"], ink: ["#1d2433", "#e6e9f0"], soft: ["#5b6475", "#a3abbb"],
  faint: ["#8a93a3", "#7a8394"], line: ["#d6dbe4", "#2f3747"], "line-strong": ["#c2c9d6", "#48526a"],
};
const SURFACES = ["page", "panel", "field", "raised", "sunken", "shimmer"];
const WORDS = ["ink", "soft", "faint", "line", "line-strong"];
// The colours that say where a comment stands and other meanings, which never take the tint.
const MEANINGS: [string, string][] = [["#b93815", "#ff9c6e"], ["#166534", "#6fdc98"], ["#b42318", "#ff8a80"], ["#93370d", "#f8b26a"], ["#2f5bd3", "#7c9cff"], ["#f97316", "#fb923c"], ["#16a34a", "#4ade80"], ["#c3cad6", "#4a5366"]];
// 24 hues round the wheel, and the offered colours, black, white and a pale yellow.
const PICKS = Array.from({ length: 24 }, (_, n) => {
  const h = (n * 15) / 360;
  const f = (k: number) => {
    const a = 0.7 * Math.min(0.45, 0.55);
    const t = (k + h * 12) % 12;
    return Math.round((0.45 - a * Math.max(-1, Math.min(t - 3, 9 - t, 1))) * 255).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}).concat(["#0f766e", "#15803d", "#7c3aed", "#c2410c", "#be123c", "#db2777", "#475569", "#ffeb3b", "#000000", "#ffffff", DEFAULT_ACCENT]);

describe("the page in the colour too (D-183)", () => {
  it("is never harder to read than Pinpoint's own, in light and dark, whatever the colour", () => {
    for (const pick of PICKS) {
      const tint = tintColours(pick);
      for (const [side, at] of [["light", 0], ["dark", 1]] as const) {
        const t = tint[side];
        for (const surface of SURFACES) {
          for (const word of WORDS) expect(contrast(t[word]!, t[surface]!), `${pick} ${side} ${word} on ${surface}`).toBeGreaterThanOrEqual(contrast(OWN[word]![at], OWN[surface]![at]) - 0.005);
          for (const meaning of MEANINGS) expect(contrast(meaning[at], t[surface]!), `${pick} ${side} ${meaning[at]} on ${surface}`).toBeGreaterThanOrEqual(contrast(meaning[at], OWN[surface]![at]) - 0.005);
        }
        // Words stay at AA on every surface.
        for (const surface of SURFACES) for (const word of ["ink", "soft"]) expect(contrast(t[word]!, t[surface]!)).toBeGreaterThanOrEqual(READABLE);
      }
    }
  });

  it("shows the colour: the page takes its hue, while white cards stay white in light", () => {
    const teal = tintColours("#0f766e");
    expect(teal.light.page).not.toBe(OWN.page![0]);
    expect(teal.dark.page).not.toBe(OWN.page![1]);
    // Its hue moves from Pinpoint's blue-grey toward the colour picked.
    const apart = (a: string) => Math.abs(hue(a) - hue("#0f766e"));
    expect(apart(teal.light.page!)).toBeLessThan(apart(OWN.page![0]) / 2);
    expect(apart(teal.dark.page!)).toBeLessThan(apart(OWN.page![1]) / 2);
    expect(teal.light.panel).toBe("#ffffff");
    expect(Object.keys(teal.light)).toEqual(TINTED.map(([name]) => name));
  });

  it("sends the page's variables only when switched on, with Pinpoint's blue when no colour is picked", () => {
    expect(appearanceVariables(null, false)).toBeNull();
    expect(appearanceVariables("#0f766e", false)).toEqual(accentVariables("#0f766e"));
    const both = appearanceVariables("#0f766e", true)!;
    expect(both.accent).toBe(accentVariables("#0f766e")!.accent);
    expect(both.page).toBe(`light-dark(${tintColours("#0f766e").light.page}, ${tintColours("#0f766e").dark.page})`);
    const blue = appearanceVariables(null, true)!;
    expect(blue.accent).toBeUndefined();
    expect(blue.page).toBe(`light-dark(${tintColours(DEFAULT_ACCENT).light.page}, ${tintColours(DEFAULT_ACCENT).dark.page})`);
  });
});
