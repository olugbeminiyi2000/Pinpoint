import { OWNER_NAME_MAX, OWNERS_MAX } from "@pinpointjs/shared/limits";
import { fiberOf } from "./read-chain";

type Owner = { type?: unknown; name?: unknown; _debugOwner?: unknown; owner?: unknown };

function nameOfType(type: unknown): string | null {
  if (typeof type === "function") return (type as { displayName?: string }).displayName || type.name || null;
  if (typeof type !== "object" || type === null) return null;
  const t = type as { displayName?: string; $$typeof?: symbol; render?: unknown; type?: unknown };
  if (/context|provider|consumer/i.test(String(t.$$typeof))) return null;
  return t.displayName || nameOfType(t.render) || nameOfType(t.type);
}

function nameOf(owner: Owner): string | null {
  if (typeof owner.name === "string" && owner.name) return owner.name;
  return nameOfType(owner.type);
}

export function readOwners(picked: Element): string[] | undefined {
  const fiber = fiberOf(picked) as Owner | null;
  if (!fiber || !("_debugOwner" in fiber)) return undefined;
  const owners: string[] = [];
  const seen = new Set<unknown>();
  let at = fiber._debugOwner as Owner | null | undefined;
  while (at && typeof at === "object" && !seen.has(at) && owners.length < OWNERS_MAX) {
    seen.add(at);
    const name = nameOf(at);
    if (name && /^[A-Za-z_$][\w$]{2,}$/.test(name) && owners[owners.length - 1] !== name) owners.push(name.slice(0, OWNER_NAME_MAX));
    at = (at._debugOwner ?? at.owner) as Owner | null | undefined;
  }
  return owners;
}
