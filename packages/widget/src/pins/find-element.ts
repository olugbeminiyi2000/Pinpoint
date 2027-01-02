import type { Anchor } from "@pinpointjs/shared";
import { readChain } from "../chain/read-chain";
import { accessibleName, cutText, textOf } from "../pick/plain-name";
import { STAMP, USE, idOf } from "../pick/stamped";

export type Found = { element: Element; sure: boolean; by: "id" | "file" | "chain" | "path" | "text" };

const DEV_ID = /:\d+:\d+$/;
const BUILD_ID = /^[0-9a-hjkmnp-tv-z]{9,11}$/;
export function fileOf(id: string): string | null {
  if (DEV_ID.test(id)) return id.replace(DEV_ID, "");
  if (BUILD_ID.test(id)) return id.slice(0, 8);
  return null;
}

export type PageTable = {
  byId: Map<string, Element[]>;
  stamped: Element[];
  chainOf: (element: Element) => readonly string[];
};

export function tablePage(doc: Document, ours: (node: EventTarget | null) => boolean): PageTable {
  const byId = new Map<string, Element[]>();
  const stamped: Element[] = [];
  for (const element of doc.querySelectorAll(`[${STAMP}],[${USE}]`)) {
    if (ours(element)) continue;
    stamped.push(element);
    const id = idOf(element);
    const same = byId.get(id);
    if (same) same.push(element);
    else byId.set(id, [element]);
  }
  const chains = new Map<Element, readonly string[]>();
  const chainOf = (element: Element) => {
    let chain = chains.get(element);
    if (!chain) chains.set(element, (chain = readChain(element).usedAt));
    return chain;
  };
  return { byId, stamped, chainOf };
}

export function editDistance(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      next.push(v);
      least = Math.min(least, v);
    }
    if (least > most) return most + 1;
    row = next;
  }
  return row[b.length]!;
}

const savedText = (element: Element) => {
  const text = textOf(element);
  return text ? cutText(text, 200) : null;
};

export function closeText(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b;
  if (a === b) return true;
  const most = Math.floor(Math.max(a.length, b.length) / 5);
  return most > 0 && editDistance(a, b, most) <= most;
}

export function scoreOf(element: Element, anchor: Anchor, index: number, win: Window): number {
  let score = 0;
  if (index === anchor.index) score += 30;
  if (anchor.text !== null && closeText(savedText(element), anchor.text)) score += 30;
  if (anchor.accessible_name !== null && accessibleName(element) === anchor.accessible_name) score += 15;
  const r = element.getBoundingClientRect();
  const x = r.left + win.scrollX;
  const y = r.top + win.scrollY;
  const away = Math.hypot(x - anchor.rect.x, y - anchor.rect.y);
  score += 15 * Math.max(0, 1 - away / 400);
  const near = (a: number, b: number) => (b === 0 ? a === 0 : Math.abs(a - b) / b <= 0.2);
  if (near(r.width, anchor.rect.w) && near(r.height, anchor.rect.h)) score += 10;
  return score;
}

export function notDrawn(anchor: Anchor, table: PageTable): boolean {
  const file = anchor.pp_id ? fileOf(anchor.pp_id) : null;
  return file !== null && !table.stamped.some((element) => fileOf(idOf(element)) === file);
}

export function agrees(element: Element, anchor: Anchor): boolean {
  if (anchor.text === null && anchor.accessible_name === null) return true;
  if (anchor.text !== null && closeText(savedText(element), anchor.text)) return true;
  return anchor.accessible_name !== null && accessibleName(element) === anchor.accessible_name;
}

const innermostOf = (elements: Element[]) => elements.filter((element) => !elements.some((other) => other !== element && element.contains(other)));

function best(candidates: Element[], anchor: Anchor, win: Window, indexOf: (element: Element) => number): { element: Element; sure: boolean } {
  const scored = candidates.map((element) => ({ element, score: scoreOf(element, anchor, indexOf(element), win) })).sort((a, b) => b.score - a.score);
  const [first, second] = scored;
  return { element: first!.element, sure: first!.score >= 50 && (!second || first!.score - second.score >= 10) };
}

export function findElement(anchor: Anchor, table: PageTable, doc: Document, ours: (node: EventTarget | null) => boolean): Found | null {
  const win = doc.defaultView!;
  const same = anchor.pp_id ? table.byId.get(anchor.pp_id) : undefined;
  if (same && same.length === 1 && agrees(same[0]!, anchor)) return { element: same[0]!, sure: true, by: "id" };
  if (same && same.length > 1 && same.some((element) => agrees(element, anchor))) return { ...best(same, anchor, win, (element) => same.indexOf(element)), by: "id" };
  const file = anchor.pp_id ? fileOf(anchor.pp_id) : null;
  if (file !== null) {
    const fromFile = table.stamped.filter((element) => fileOf(idOf(element)) === file);
    if (fromFile.length === 0) return null;
    const agreeing = innermostOf(fromFile.filter((element) => agrees(element, anchor)));
    const placeOf = (element: Element) => table.byId.get(idOf(element))?.indexOf(element) ?? 0;
    if (agreeing.length > 0) return { ...best(agreeing, anchor, win, placeOf), by: "file" };
  }
  if (anchor.usage_chain.length > 0) {
    const wanted = new Set(anchor.usage_chain);
    let most = 0;
    let candidates: Element[] = [];
    for (const element of table.stamped) {
      const shared = table.chainOf(element).filter((place) => wanted.has(place)).length;
      if (shared > most) {
        most = shared;
        candidates = [element];
      } else if (shared === most && shared > 0) candidates.push(element);
    }
    const innermost = innermostOf(candidates.filter((element) => agrees(element, anchor)));
    if (innermost.length > 0) return { ...best(innermost, anchor, win, (element) => innermost.indexOf(element)), by: "chain" };
  }
  try {
    const element = anchor.css_path === "body" ? doc.body : anchor.css_path ? doc.body.querySelector(`:scope > ${anchor.css_path}`) : null;
    if (element && !ours(element) && agrees(element, anchor)) return { element, sure: false, by: "path" };
  } catch {
  }
  if (anchor.text !== null) {
    const candidates = anchor.pp_id ? table.stamped : [...doc.body.querySelectorAll("*")].filter((el) => !ours(el) && !el.closest("[data-pinpoint-ui],script,style,template,noscript"));
    const saying = candidates.filter((element) => savedText(element) === anchor.text);
    const innermost = saying.filter((element) => !saying.some((other) => other !== element && element.contains(other)));
    if (innermost.length > 0) return { element: best(innermost, anchor, win, (element) => innermost.indexOf(element)).element, sure: false, by: "text" };
  }
  return null;
}

export function shown(element: Element): boolean {
  if (!element.isConnected) return false;
  const r = element.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}
