// Where a picked element comes from, read at run time (design.md 4.4).
//
// The build stamps `data-pp` on real elements ("drawn at") and `data-pp-at` on component uses
// ("used at"). A component use leaves no element of its own in the page, but React keeps every
// component's props in its own tree, the fiber tree. Each element React draws holds a link
// into that tree on a property named `__reactFiber$<random>`; each fiber links to its parent
// through `return` and keeps its props in `memoizedProps`. Walking up once from the picked
// element collects every use site around it, innermost first.
//
// `__reactFiber$` is not an official React API. If it is missing, the chain is empty and only
// "drawn at" is known; `fiberFound` says so, so the caller can tell "no uses" from "cannot see".

export type Fiber = {
  return: Fiber | null;
  memoizedProps: unknown;
};

export type Chain = {
  drawnAt: string | null; // data-pp of the picked element or its nearest stamped parent
  usedAt: string[]; // data-pp-at and data-pp-sc ids, innermost first, each once
  fiberFound: boolean;
  steps: number; // fibers visited: the cost of this walk (design.md 4.8, A10)
};

const FIBER_PREFIX = "__reactFiber$";

// The fiber of an element, or of its nearest parent element that has one (text and
// elements added outside React have none).
export function fiberOf(start: Element): Fiber | null {
  for (let node: Element | null = start; node; node = node.parentElement) {
    for (const key of Object.keys(node)) {
      if (key.startsWith(FIBER_PREFIX)) return (node as unknown as Record<string, Fiber>)[key] ?? null;
    }
  }
  return null;
}

// The use ids a fiber carries, innermost first: its own use (`data-pp-at`), then the uses of
// the server components that returned it (`data-pp-sc`, D-028), which React in the browser
// never sees as components of their own.
function useIds(fiber: Fiber): string[] {
  const props = fiber.memoizedProps;
  if (typeof props !== "object" || props === null) return [];
  const own = (props as Record<string, unknown>)["data-pp-at"];
  const server = (props as Record<string, unknown>)["data-pp-sc"];
  const ids = typeof own === "string" && own !== "" ? [own] : [];
  if (typeof server === "string") ids.push(...server.split(" ").filter((id) => id !== ""));
  return ids;
}

// A walk never runs forever, even on a damaged tree: it stops after `maxSteps` fibers.
export function readChain(picked: Element, maxSteps = 100_000): Chain {
  const drawnAt = picked.closest("[data-pp]")?.getAttribute("data-pp") ?? null;
  const usedAt: string[] = [];
  const seen = new Set<string>();
  let steps = 0;
  const first = fiberOf(picked);
  for (let fiber = first; fiber && steps < maxSteps; fiber = fiber.return) {
    steps++;
    // One use often shows on several fibers: a component that passes its props on to an inner
    // component or element, memo and forwardRef wrappers, or a server component's ids carried
    // by both a client component and the element it draws. Keep each the first time it shows.
    // (A component drawn inside itself at the same place, as in a tree, shows once.)
    for (const id of useIds(fiber)) {
      if (!seen.has(id)) {
        seen.add(id);
        usedAt.push(id);
      }
    }
  }
  return { drawnAt, usedAt, fiberFound: first !== null, steps };
}
