// Whether Pinpoint wakes on this page (design.md 5.2). For everyone else this is the only work the
// loader does: two checks, then nothing (rule 2).
//
// - `?pp=1` (or any `pp` value but 0) in the address turns it on, and the browser remembers that
//   for this project, so it stays on while the reviewer moves around the app.
// - `?pp=0` turns it off again and forgets.
// - Otherwise it wakes only if this browser remembers being turned on.
// In M3 the remembered switch becomes the reviewer's widget token (design.md 11.2).

export const onKey = (project: string) => `pp:${project}:on`;

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;

export function shouldWake(search: string, storage: Storage | null, project: string): boolean {
  // Cheap first: most addresses have no "pp" at all.
  const asked = search.includes("pp") ? new URLSearchParams(search).get("pp") : null;
  try {
    if (asked === "0") {
      storage?.removeItem(onKey(project));
      return false;
    }
    if (asked !== null) {
      storage?.setItem(onKey(project), "1");
      return true;
    }
    return storage?.getItem(onKey(project)) === "1";
  } catch {
    // Storage switched off by the browser (some private modes): only the address counts.
    return asked !== null && asked !== "0";
  }
}
