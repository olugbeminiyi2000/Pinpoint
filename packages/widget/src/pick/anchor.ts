// Everything saved about a picked element so it can be found again later (design.md 7.2): several
// clues, because any single one can break when the page changes.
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

// "main > section:nth-of-type(2) > div > p": tags and their place among siblings of the same tag,
// up to the page's body. No ids or classes: apps make those up and change them.
export function cssPath(element: Element): string {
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

// The element's box on the page (not the screen), so scrolling does not change it.
export function pageRect(element: Element, win: Window): Rect {
  const r = element.getBoundingClientRect();
  return { x: round(r.left + win.scrollX), y: round(r.top + win.scrollY), w: round(r.width), h: round(r.height) };
}

export type PickExtras = { words: Words | null; area: Rect | null };

export function anchorOf(element: Element, win: Window, extras: PickExtras = { words: null, area: null }): Anchor {
  const chain = readChain(element);
  const owners = readOwners(element);
  // Spaced between separate elements, as the label reads it ("Orders Every order…", D-058).
  const text = textOf(element);
  return {
    pp_id: idOf(element),
    usage_chain: chain.usedAt.slice(0, 200),
    fiber_found: chain.fiberFound,
    index: indexAmongSame(element),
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

// React links each element to its tree only once it takes over the page the server sent, which
// can be seconds after the page shows (L-025). A part chosen before then has no chain yet. React
// keeps the server's elements when it takes over, so the chosen element gets its link later and
// the chain is read again (D-073).
export function withChainNow(anchor: Anchor, element: Element): Anchor {
  if (anchor.fiber_found || !element.isConnected) return anchor;
  const chain = readChain(element);
  if (!chain.fiberFound) return anchor;
  const owners = readOwners(element);
  return { ...anchor, usage_chain: chain.usedAt.slice(0, 200), fiber_found: true, ...(owners === undefined ? {} : { owners }) };
}

export const CHAIN_WAIT_MS = 5000;
export const CHAIN_LOOK_MS = 100;

// At sending: the chain read again, and if React has still not taken the element over, waited
// for, a look every CHAIN_LOOK_MS up to CHAIN_WAIT_MS. Only an element the app drew (stamped by
// the build) and still on the page is waited for; after the wait the comment goes as it is, its
// fiber_found saying the chain could not be read.
export async function anchorWhenReady(
  anchor: Anchor,
  element: Element,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((done) => setTimeout(done, ms)),
): Promise<Anchor> {
  let now = withChainNow(anchor, element);
  if (now.fiber_found || !element.closest("[data-pp]")) return now;
  for (let waited = 0; waited < CHAIN_WAIT_MS && !now.fiber_found && element.isConnected; waited += CHAIN_LOOK_MS) {
    await wait(CHAIN_LOOK_MS);
    now = withChainNow(now, element);
  }
  return now;
}
