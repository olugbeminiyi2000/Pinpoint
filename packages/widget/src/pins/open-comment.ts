import type { Anchor, StepRecord } from "@pinpointjs/shared";
import { findElement, shown, tablePage, type Found } from "./find-element";

export const STEP_WAIT_MS = 3000;
export const STEP_GAP_MS = 250;
export const PART_WAIT_MS = 3000;
const LOOK_MS = 100;

export type Plan = { press: StepRecord[]; listed: StepRecord[]; why: "wrote" | null };
export type Replayed = { listed: StepRecord[]; why: "wrote" | "lost" | null };

export function openNumber(asked: string | null | undefined): string | null {
  return asked && /^[a-z0-9][a-z0-9-]{0,31}-[0-9]{1,9}$/i.test(asked) ? asked.toUpperCase() : null;
}

export function pageOf(pathAndQuery: string): string {
  const at = pathAndQuery.indexOf("?");
  if (at < 0) return pathAndQuery;
  const query = new URLSearchParams(pathAndQuery.slice(at + 1));
  query.delete("pp");
  query.delete("pp_open");
  const rest = query.toString();
  return pathAndQuery.slice(0, at) + (rest ? `?${rest}` : "");
}

export function planReplay(steps: readonly StepRecord[], page: string): Plan {
  const here = pageOf(page);
  let from = steps.length;
  while (from > 0 && pageOf(steps[from - 1]!.path) === here) from--;
  const run = steps.slice(from);
  const wrote = run.findIndex((step) => step.wrote);
  return wrote < 0 ? { press: run, listed: [], why: null } : { press: run.slice(0, wrote), listed: run.slice(wrote), why: "wrote" };
}

export function stepElement(step: StepRecord, doc: Document, ours: (node: EventTarget | null) => boolean): Element | null {
  const all = [...doc.querySelectorAll(`[data-pp="${step.pp_id.replace(/["\\]/g, "\\$&")}"]`)];
  const element = all[step.index];
  return element && !ours(element) && shown(element) ? element : null;
}

const wait = (win: Window, ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export async function waitFor<T>(win: Window, ms: number, look: () => T | null): Promise<T | null> {
  const until = Date.now() + ms;
  for (;;) {
    const got = look();
    if (got !== null || Date.now() >= until) return got;
    await wait(win, LOOK_MS);
  }
}

export function press(element: Element, win: Window): void {
  const r = element.getBoundingClientRect();
  const at = { bubbles: true, cancelable: true, composed: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
  const Pointer = (win as Window & typeof globalThis).PointerEvent ?? (win as Window & typeof globalThis).MouseEvent;
  const Mouse = (win as Window & typeof globalThis).MouseEvent;
  element.dispatchEvent(new Pointer("pointerdown", { ...at, pointerType: "mouse", isPrimary: true, buttons: 1 } as PointerEventInit));
  element.dispatchEvent(new Mouse("mousedown", { ...at, buttons: 1 }));
  if (element instanceof (win as Window & typeof globalThis).HTMLElement) element.focus({ preventScroll: true });
  element.dispatchEvent(new Pointer("pointerup", { ...at, pointerType: "mouse", isPrimary: true } as PointerEventInit));
  element.dispatchEvent(new Mouse("mouseup", at));
  element.dispatchEvent(new Mouse("click", at));
}

function repeat(step: StepRecord, element: Element, win: Window): void {
  if (step.kind === "key" && step.key === "Escape") {
    const Keyboard = (win as Window & typeof globalThis).KeyboardEvent;
    const at = { key: "Escape", code: "Escape", bubbles: true, cancelable: true, composed: true };
    element.dispatchEvent(new Keyboard("keydown", at));
    element.dispatchEvent(new Keyboard("keyup", at));
    return;
  }
  press(element, win);
}

export async function replay(plan: Plan, win: Window, ours: (node: EventTarget | null) => boolean): Promise<Replayed> {
  for (const [k, step] of plan.press.entries()) {
    const element = await waitFor(win, STEP_WAIT_MS, () => stepElement(step, win.document, ours));
    if (!element) return { listed: [...plan.press.slice(k), ...plan.listed], why: "lost" };
    repeat(step, element, win);
    await wait(win, STEP_GAP_MS);
  }
  return { listed: plan.listed, why: plan.why };
}

export function findPart(anchor: Anchor, win: Window, ours: (node: EventTarget | null) => boolean): Promise<Found | null> {
  return waitFor(win, PART_WAIT_MS, () => {
    const found = findElement(anchor, tablePage(win.document, ours), win.document, ours);
    return found && shown(found.element) ? found : null;
  });
}

const ROUTER_OWN = ["__NA", "_N", "__PRIVATE_NEXTJS_INTERNALS_TREE"];
export function stateToKeep(state: unknown): unknown {
  if (!state || typeof state !== "object" || Array.isArray(state)) return state;
  if (!ROUTER_OWN.some((key) => key in state)) return state;
  const kept: Record<string, unknown> = { ...(state as Record<string, unknown>) };
  for (const key of ROUTER_OWN) delete kept[key];
  return kept;
}

export const FORGET_AGAIN_MS = [500, 1500, 3000, 6000, 10000];

function forgetOnce(win: Window): void {
  try {
    const url = new URL(win.location.href);
    if (!url.searchParams.has("pp_open")) return;
    url.searchParams.delete("pp_open");
    win.history.replaceState(stateToKeep(win.history.state), "", url.pathname + url.search + url.hash);
  } catch {
  }
}

export function forgetOpen(win: Window): void {
  forgetOnce(win);
  for (const ms of FORGET_AGAIN_MS) setTimeout(() => forgetOnce(win), ms);
}

export function stepWords(step: StepRecord): string {
  if (step.kind === "key" && step.key === "Escape") return "Press Esc";
  return `Press ${step.name || "a part of the page"}`;
}
