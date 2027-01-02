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
