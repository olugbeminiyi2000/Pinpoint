// The components that made a picked element, innermost first: React's owner chain (design.md 15).
//
// In a development build React 19 links each fiber to its owner, the component whose render
// wrote that element: `_debugOwner`. A server component's owner is a plain record of its own
// ({ name, owner }) rather than a fiber. Following the links from the element's fiber gives the
// chain the app's code wrote ("Overview", "TurnoverCard", "Card"), including library components
// the build does not stamp. A production build keeps no owners: the chain is then left out.
//
// `_debugOwner` is not an official React API, like the fiber link itself (read-chain.ts). If it
// changes, the chain is only left out: nothing else depends on it.
import { OWNER_NAME_MAX, OWNERS_MAX } from "@pinpointjs/shared/limits";
import { fiberOf } from "./read-chain";

type Owner = { type?: unknown; name?: unknown; _debugOwner?: unknown; owner?: unknown };

// The name a component was given: its own, or the one inside forwardRef and memo. A context or a
// plain element has none.
function nameOfType(type: unknown): string | null {
  if (typeof type === "function") return (type as { displayName?: string }).displayName || type.name || null;
  if (typeof type !== "object" || type === null) return null;
  const t = type as { displayName?: string; $$typeof?: symbol; render?: unknown; type?: unknown };
  if (/context|provider|consumer/i.test(String(t.$$typeof))) return null;
  return t.displayName || nameOfType(t.render) || nameOfType(t.type);
}

function nameOf(owner: Owner): string | null {
  if (typeof owner.name === "string" && owner.name) return owner.name; // a server component
  return nameOfType(owner.type);
}

export function readOwners(picked: Element): string[] | undefined {
  const fiber = fiberOf(picked) as Owner | null;
  if (!fiber || !("_debugOwner" in fiber)) return undefined; // a production build: no owners kept
  const owners: string[] = [];
  const seen = new Set<unknown>();
  let at = fiber._debugOwner as Owner | null | undefined;
  while (at && typeof at === "object" && !seen.has(at) && owners.length < OWNERS_MAX) {
    seen.add(at);
    const name = nameOf(at);
    // Minified names ("t", "Hx") are not names anyone wrote; a repeat in a row says nothing more.
    if (name && /^[A-Za-z_$][\w$]{2,}$/.test(name) && owners[owners.length - 1] !== name) owners.push(name.slice(0, OWNER_NAME_MAX));
    at = (at._debugOwner ?? at.owner) as Owner | null | undefined;
  }
  return owners;
}
