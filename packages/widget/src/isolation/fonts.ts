export const TEXT_FAMILY = "Pinpoint Inter";
export const MONO_FAMILY = "Pinpoint Mono";

export function addFonts(doc: Document, server: string): void {
  if (typeof FontFace !== "function") return;
  for (const [family, file] of [[TEXT_FAMILY, "inter.woff2"], [MONO_FAMILY, "mono.woff2"]] as const) {
    try {
      const face = new FontFace(family, `url(${server}/widget/fonts/${file})`, { weight: "100 900", display: "swap" });
      doc.fonts.add(face);
      face.load().catch(() => {
      });
    } catch {
    }
  }
}
