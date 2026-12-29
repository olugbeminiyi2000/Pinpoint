// Room at the bottom of the page for Pinpoint's bar (D-055).
//
// The bar is fixed across the bottom of the screen while picking. So that nothing of the page is
// left hidden under it, <html> gets that much more padding at its bottom: the page can then be
// scrolled that much further, and its last part comes up above the bar. This works for a page
// that scrolls as a whole and for an app drawn in one screen-high frame with its own scrolling
// box inside (the whole frame moves up by the bar's height). What the page itself fixes to the
// bottom of the screen stays where the page put it, under the bar.
//
// The room is one rule in Pinpoint's own <style> element, never a change to <html>'s attributes:
// the widget can arrive before a React app has hydrated, and React stops with a mismatch if an
// attribute of <html> differs from what the server drew (D-059). The page's own padding is read
// first and added to; taking the element away puts the page back exactly. (A page that sets an
// inline padding-bottom on <html> with !important keeps it: nothing can outrank that.)
export type Room = { set(height: number): void; restore(): void };

export function giveRoom(doc: Document): Room {
  let sheet: { node: HTMLStyleElement; base: number } | null = null;
  const restore = () => {
    sheet?.node.remove();
    sheet = null;
  };
  return {
    set(height) {
      if (height <= 0) return restore();
      if (!sheet) {
        const base = parseFloat(doc.defaultView?.getComputedStyle(doc.documentElement).paddingBottom ?? "0") || 0;
        const node = doc.createElement("style");
        node.setAttribute("data-pinpoint-ui", "");
        (doc.head ?? doc.documentElement).append(node);
        sheet = { node, base };
      }
      sheet.node.textContent = `html{padding-bottom:${sheet.base + Math.round(height)}px!important}`;
    },
    restore,
  };
}
