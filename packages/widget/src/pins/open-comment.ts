// Open in app (design.md 13.3, 8.4, M4 step 9, D-158): the page was opened at the comment's address
// with `?pp_open=SAMPLE-42`. The widget repeats the steps the reviewer took on this page before
// commenting, so a dialog or a menu the part was in is open again, then finds the part (8.1).
//
// - Only the steps since the page was loaded count: the last run of steps made on this page.
// - A step that changed data (it was followed by a request other than a read) is never repeated
//   (8.4, rule 6): the replay stops there, and it and the steps after it are listed for the person.
// - A step whose part does not appear within a few seconds stops the replay the same way.
import type { Anchor, StepRecord } from "@pinpointjs/shared";
import { findElement, shown, tablePage, type Found } from "./find-element";

export const STEP_WAIT_MS = 3000; // how long a step's part may take to appear (an app still loading)
export const STEP_GAP_MS = 250; // after each press, for the app to answer it
export const PART_WAIT_MS = 3000; // how long the comment's own part may take to appear
const LOOK_MS = 100;

export type Plan = { press: StepRecord[]; listed: StepRecord[]; why: "wrote" | null };
export type Replayed = { listed: StepRecord[]; why: "wrote" | "lost" | null };

// The comment number `?pp_open=` asked for, such as SAMPLE-42 (a project key, a dash, a number), or
// null for anything else.
export function openNumber(asked: string | null | undefined): string | null {
  return asked && /^[a-z0-9][a-z0-9-]{0,31}-[0-9]{1,9}$/i.test(asked) ? asked.toUpperCase() : null;
}

// A page's path and query, without Pinpoint's own switches, so `/orders?pp=1` is `/orders`.
export function pageOf(pathAndQuery: string): string {
  const at = pathAndQuery.indexOf("?");
  if (at < 0) return pathAndQuery;
  const query = new URLSearchParams(pathAndQuery.slice(at + 1));
  query.delete("pp");
  query.delete("pp_open");
  const rest = query.toString();
  return pathAndQuery.slice(0, at) + (rest ? `?${rest}` : "");
}

// The steps to repeat and those only to list, for a comment made at `page` (its path and query).
export function planReplay(steps: readonly StepRecord[], page: string): Plan {
  const here = pageOf(page);
  let from = steps.length;
  while (from > 0 && pageOf(steps[from - 1]!.path) === here) from--;
  const run = steps.slice(from);
  const wrote = run.findIndex((step) => step.wrote);
  return wrote < 0 ? { press: run, listed: [], why: null } : { press: run.slice(0, wrote), listed: run.slice(wrote), why: "wrote" };
}

// A step's part: the element with its id at its place among those with the same id.
export function stepElement(step: StepRecord, doc: Document, ours: (node: EventTarget | null) => boolean): Element | null {
  const all = [...doc.querySelectorAll(`[data-pp="${step.pp_id.replace(/["\\]/g, "\\$&")}"]`)];
  const element = all[step.index];
  return element && !ours(element) && shown(element) ? element : null;
}

const wait = (win: Window, ms: number) => new Promise<void>((done) => setTimeout(done, ms));

// Asks again every 100 ms until it gives something or the time is up.
export async function waitFor<T>(win: Window, ms: number, look: () => T | null): Promise<T | null> {
  const until = Date.now() + ms;
  for (;;) {
    const got = look();
    if (got !== null || Date.now() >= until) return got;
    await wait(win, LOOK_MS);
  }
}

// A press as a person makes it: pointer, mouse and click, so a menu that opens on the pointer going
// down opens too.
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
  // A click, or Enter or Space on a part: a press.
  press(element, win);
}

// Repeats the steps it may, in order; says which were left for the person and why.
export async function replay(plan: Plan, win: Window, ours: (node: EventTarget | null) => boolean): Promise<Replayed> {
  for (const [k, step] of plan.press.entries()) {
    const element = await waitFor(win, STEP_WAIT_MS, () => stepElement(step, win.document, ours));
    if (!element) return { listed: [...plan.press.slice(k), ...plan.listed], why: "lost" };
    repeat(step, element, win);
    await wait(win, STEP_GAP_MS);
  }
  return { listed: plan.listed, why: plan.why };
}

// The comment's own part, once it is on the screen.
export function findPart(anchor: Anchor, win: Window, ours: (node: EventTarget | null) => boolean): Promise<Found | null> {
  return waitFor(win, PART_WAIT_MS, () => {
    const found = findElement(anchor, tablePage(win.document, ours), win.document, ours);
    return found && shown(found.element) ? found : null;
  });
}

// The address without `pp_open`, so a reload does not open the comment again. The page itself is
// not reloaded or moved.
// The app's router keeps what it put in the history entry. Next.js takes a change in only when its
// own markers are not in the state handed over (it lets its own changes through untouched, then
// writes its old address back): so they are left out, and Next.js adds them again itself.
const ROUTER_OWN = ["__NA", "_N", "__PRIVATE_NEXTJS_INTERNALS_TREE"];
export function stateToKeep(state: unknown): unknown {
  if (!state || typeof state !== "object" || Array.isArray(state)) return state;
  if (!ROUTER_OWN.some((key) => key in state)) return state;
  const kept: Record<string, unknown> = { ...(state as Record<string, unknown>) };
  for (const key of ROUTER_OWN) delete kept[key];
  return kept;
}

// A router that is still starting writes back the address it began with (Next.js in development,
// seen in the whole-flow test), so pp_open is looked for again for a while, and taken out again.
export const FORGET_AGAIN_MS = [500, 1500, 3000, 6000, 10000];

function forgetOnce(win: Window): void {
  try {
    const url = new URL(win.location.href);
    if (!url.searchParams.has("pp_open")) return;
    url.searchParams.delete("pp_open");
    win.history.replaceState(stateToKeep(win.history.state), "", url.pathname + url.search + url.hash);
  } catch {
    // never in the app's way
  }
}

export function forgetOpen(win: Window): void {
  forgetOnce(win);
  for (const ms of FORGET_AGAIN_MS) setTimeout(() => forgetOnce(win), ms);
}

// How a left step is said: "Press Save" or "Press Esc".
export function stepWords(step: StepRecord): string {
  if (step.kind === "key" && step.key === "Escape") return "Press Esc";
  return `Press ${step.name || "a part of the page"}`;
}
