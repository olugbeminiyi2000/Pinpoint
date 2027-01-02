export const onKey = (project: string) => `pp:${project}:on`;

type Storage = Pick<globalThis.Storage, "getItem" | "setItem" | "removeItem">;

export function shouldWake(search: string, storage: Storage | null, project: string): boolean {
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
    return asked !== null && asked !== "0";
  }
}
