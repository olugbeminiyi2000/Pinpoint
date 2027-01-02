export type Fiber = {
  return: Fiber | null;
  memoizedProps: unknown;
};

export type Chain = {
  drawnAt: string | null;
  usedAt: string[];
  fiberFound: boolean;
  steps: number;
};

const FIBER_PREFIX = "__reactFiber$";

export function fiberOf(start: Element): Fiber | null {
  for (let node: Element | null = start; node; node = node.parentElement) {
    for (const key of Object.keys(node)) {
      if (key.startsWith(FIBER_PREFIX)) return (node as unknown as Record<string, Fiber>)[key] ?? null;
    }
  }
  return null;
}

function useIds(fiber: Fiber): string[] {
  const props = fiber.memoizedProps;
  if (typeof props !== "object" || props === null) return [];
  const own = (props as Record<string, unknown>)["data-pp-at"];
  const server = (props as Record<string, unknown>)["data-pp-sc"];
  const ids = typeof own === "string" && own !== "" ? [own] : [];
  if (typeof server === "string") ids.push(...server.split(" ").filter((id) => id !== ""));
  return ids;
}

export function readChain(picked: Element, maxSteps = 100_000): Chain {
  const drawnAt = picked.closest("[data-pp]")?.getAttribute("data-pp") ?? null;
  const usedAt: string[] = [];
  const seen = new Set<string>();
  let steps = 0;
  const first = fiberOf(picked);
  for (let fiber = first; fiber && steps < maxSteps; fiber = fiber.return) {
    steps++;
    for (const id of useIds(fiber)) {
      if (!seen.has(id)) {
        seen.add(id);
        usedAt.push(id);
      }
    }
  }
  return { drawnAt, usedAt, fiberFound: first !== null, steps };
}
