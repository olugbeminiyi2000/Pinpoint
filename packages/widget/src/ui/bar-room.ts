let barHeight = 0;

export function setBarHeight(height: number): void {
  barHeight = Math.max(0, Math.round(height));
}

export function roomHeight(win: { innerHeight: number } = window): number {
  return Math.max(0, win.innerHeight - barHeight);
}

export function roomWidth(doc: Document = document): number {
  return doc.documentElement.clientWidth || doc.defaultView?.innerWidth || 0;
}
