// The part of the screen the page is seen in: everything above Pinpoint's bar (D-055). The label,
// the menu, the words chip and the form are placed within it, so the bar never covers them.
let barHeight = 0;

export function setBarHeight(height: number): void {
  barHeight = Math.max(0, Math.round(height));
}

export function roomHeight(win: { innerHeight: number } = window): number {
  return Math.max(0, win.innerHeight - barHeight);
}

// The width the page is seen in: without its scrollbar, which the room above gives a page that
// fits the screen exactly (a menu placed by the window's width ran under it).
export function roomWidth(doc: Document = document): number {
  return doc.documentElement.clientWidth || doc.defaultView?.innerWidth || 0;
}
