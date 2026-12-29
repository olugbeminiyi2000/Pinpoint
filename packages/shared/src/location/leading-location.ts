// Which place a brief leads with (design.md 4.5). A shared component's <div> is rarely what the
// reviewer means: they mean this card on this page. So the brief leads with the nearest place,
// counting outward from the element itself, that is outside the project's shared folders.
import type { Location } from "../comment/code-location-schema";

// Whether a file sits inside one of the folders ("src/components" holds
// "src/components/card.tsx", not "src/components-old/x.tsx").
export function inFolders(file: string, folders: readonly string[]): boolean {
  return folders.some((folder) => {
    const prefix = folder.replace(/\/+$/, "") + "/";
    return file.startsWith(prefix);
  });
}

// The element itself first, then its usage sites innermost first. When every place is shared
// (or there is no chain), the element itself.
export function leadingLocation(drawnAt: Location | null, usedAt: readonly Location[]): Location | null {
  const all = drawnAt ? [drawnAt, ...usedAt] : [...usedAt];
  return all.find((place) => !place.shared) ?? all[0] ?? null;
}
