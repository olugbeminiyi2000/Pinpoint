import type { Location } from "../comment/code-location-schema";

export function inFolders(file: string, folders: readonly string[]): boolean {
  return folders.some((folder) => {
    const prefix = folder.replace(/\/+$/, "") + "/";
    return file.startsWith(prefix);
  });
}

export function leadingLocation(drawnAt: Location | null, usedAt: readonly Location[]): Location | null {
  const all = drawnAt ? [drawnAt, ...usedAt] : [...usedAt];
  return all.find((place) => !place.shared) ?? all[0] ?? null;
}
