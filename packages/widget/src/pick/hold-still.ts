// Holding the page still while picking (D-051).
//
// A touchpad can pull a page past its top or bottom and let it spring back (the "bounce"). The
// browser does that on its own, out of the page's sight: no scroll event, and every element still
// reports the place it had. Pinpoint's outline, drawn on top at that place, stays behind while the
// page moves under it, and nothing on the page can follow it.
//
// So while picking, the page is told not to bounce: `overscroll-behavior: none` on <html>, the
// element that scrolls the page. Scrolling itself is unchanged. It is the one style Pinpoint puts on
// the app's own page, only while picking, and the page's own value is put back exactly afterwards.
export function holdStill(doc: Document): () => void {
  const root = doc.documentElement;
  const value = root.style.getPropertyValue("overscroll-behavior");
  const priority = root.style.getPropertyPriority("overscroll-behavior");
  root.style.setProperty("overscroll-behavior", "none", "important");
  return () => {
    if (value) root.style.setProperty("overscroll-behavior", value, priority);
    else root.style.removeProperty("overscroll-behavior");
    if (!root.getAttribute("style")) root.removeAttribute("style");
  };
}
