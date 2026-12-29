// The pages opened in this tab, oldest first, so a page knows whether it has one to go back to.
// A page is its path: changing a filter updates the step rather than adding one (D-039).
const key = "fernleaf:trail";

export function readTrail(): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? "[]") as string[];
  } catch {
    return [];
  }
}

export function recordPage(path: string) {
  const trail = readTrail();
  if (trail.at(-1) === path) return;
  if (trail.at(-2) === path) trail.pop();
  else trail.push(path);
  sessionStorage.setItem(key, JSON.stringify(trail.slice(-30)));
}
