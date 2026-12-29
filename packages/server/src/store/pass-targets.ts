// Who a project's comments may be passed on to (D-155), worked out the same way for every store:
// its people whose role lets them see comments, and the Owners, who see every project; each once,
// by name.
import type { PassTarget } from "./store";

export function passTargetsOf(members: { id: string; name: string; permissions: readonly string[] }[], owners: { id: string; name: string }[]): PassTarget[] {
  const found = new Map<string, string>();
  for (const m of members) if (m.permissions.includes("view")) found.set(m.id, m.name);
  for (const o of owners) found.set(o.id, o.name);
  return [...found].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
