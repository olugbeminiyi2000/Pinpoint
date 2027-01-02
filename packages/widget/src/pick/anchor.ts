import type { Anchor, Rect, Words } from "@pinpointjs/shared";
import { readOwners } from "../chain/read-owners";
import { readChain } from "../chain/read-chain";
import { accessibleName, cutText, textOf } from "./plain-name";
import { idOf, indexAmongSame } from "./stamped";

const IMPLICIT_ROLES: Record<string, string> = {
  button: "button",
  a: "link",
  img: "img",
  h1: "heading",
  h2: "heading",
  h3: "heading",
  h4: "heading",
  h5: "heading",
  h6: "heading",
  table: "table",
  tr: "row",
  td: "cell",
  th: "columnheader",
  ul: "list",
  ol: "list",
  li: "listitem",
  nav: "navigation",
  dialog: "dialog",
  textarea: "textbox",
  select: "combobox",
  p: "text",
  span: "text",
};

export function roleOf(element: Element): string | null {
  return element.getAttribute("role") ?? IMPLICIT_ROLES[element.tagName.toLowerCase()] ?? (element.tagName === "INPUT" ? "textbox" : null);
}

export function cssPath(element: Element): string {
  if (element === element.ownerDocument.body) return "body";
  const parts: string[] = [];
  for (let node: Element | null = element; node && node.tagName !== "BODY" && node.tagName !== "HTML"; node = node.parentElement) {
    const tag = node.tagName.toLowerCase();
    const parent = node.parentElement;
    const same = parent ? [...parent.children].filter((child) => child.tagName === node!.tagName) : [];
    parts.unshift(same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(node) + 1})` : tag);
  }
  return cutText(parts.join(" > "), 2000);
}

const round = (n: number) => Math.round(n * 100) / 100;

export function pageRect(element: Element, win: Window): Rect {
  const r = element.getBoundingClientRect();
  return { x: round(r.left + win.scrollX), y: round(r.top + win.scrollY), w: round(r.width), h: round(r.height) };
}

export type PickExtras = { words: Words | null; area: Rect | null };

export function anchorOf(element: Element, win: Window, extras: PickExtras = { words: null, area: null }, standalone = false): Anchor {
  const chain = standalone ? { usedAt: [], fiberFound: false } : readChain(element);
  const owners = standalone ? undefined : readOwners(element);
  const text = textOf(element);
  return {
    pp_id: standalone ? null : idOf(element) || null,
    usage_chain: chain.usedAt.slice(0, 200),
    fiber_found: chain.fiberFound,
    index: standalone ? 0 : indexAmongSame(element),
    text: text ? cutText(text, 200) : null,
    role: roleOf(element),
    accessible_name: (() => {
      const name = accessibleName(element);
      return name ? cutText(name, 200) : null;
    })(),
    css_path: cssPath(element),
    rect: pageRect(element, win),
    scroll: { x: round(win.scrollX), y: round(win.scrollY) },
    words: extras.words,
    area: extras.area,
    ...(owners === undefined ? {} : { owners }),
  };
}

export function withChainNow(anchor: Anchor, element: Element): Anchor {
  if (anchor.fiber_found || !element.isConnected) return anchor;
  const chain = readChain(element);
  if (!chain.fiberFound) return anchor;
  const owners = readOwners(element);
  return { ...anchor, usage_chain: chain.usedAt.slice(0, 200), fiber_found: true, ...(owners === undefined ? {} : { owners }) };
}

export const CHAIN_WAIT_MS = 5000;
export const CHAIN_LOOK_MS = 100;

export async function anchorWhenReady(
  anchor: Anchor,
  element: Element,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((done) => setTimeout(done, ms)),
): Promise<Anchor> {
  if (!anchor.pp_id) return anchor;
  let now = withChainNow(anchor, element);
  if (now.fiber_found || !element.closest("[data-pp]")) return now;
  for (let waited = 0; waited < CHAIN_WAIT_MS && !now.fiber_found && element.isConnected; waited += CHAIN_LOOK_MS) {
    await wait(CHAIN_LOOK_MS);
    now = withChainNow(now, element);
  }
  return now;
}
