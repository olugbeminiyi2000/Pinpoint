// The widget's fonts (D-032, D-033): Inter for text and JetBrains Mono for code places, served by
// Pinpoint's own server and added through the browser's font list (FontFace) under names only
// Pinpoint uses, so no style is added to the app's page. If they cannot load, the system fonts
// named after them in the styles are used.
export const TEXT_FAMILY = "Pinpoint Inter";
export const MONO_FAMILY = "Pinpoint Mono";

export function addFonts(doc: Document, server: string): void {
  if (typeof FontFace !== "function") return;
  for (const [family, file] of [[TEXT_FAMILY, "inter.woff2"], [MONO_FAMILY, "mono.woff2"]] as const) {
    try {
      const face = new FontFace(family, `url(${server}/widget/fonts/${file})`, { weight: "100 900", display: "swap" });
      doc.fonts.add(face);
      face.load().catch(() => {
        // The system font stands in.
      });
    } catch {
      // as above
    }
  }
}
