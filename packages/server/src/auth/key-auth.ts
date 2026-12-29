// Requests made with a key (design.md 11.4, 11.6, M3 step 4): an agent or CI sends
// `Authorization: Bearer ppk_...`. The key is found by its SHA-256, and what it may do is worked out
// now, on every request: its role's permissions that its person still holds on its project, never
// one that manages who may do what. A key that is turned off, past its end date, or whose person is
// turned off or no longer on the project, is refused with the reason, so whoever set it up knows
// what to do.
import { KEY_PATTERN } from "@pinpointjs/shared";
import { EVERYTHING, keyHolds, type Held } from "../access/permissions";
import type { AccountRecord, Store } from "../store/store";
import { tokenHash } from "./tokens";

// A request's key, once it is known to work.
export type KeyContext = { id: string; projectKey: string; person: AccountRecord; held: Held };

export type KeyRead = { key: KeyContext } | { refused: string };

const BEARER = /^Bearer\s+(\S+)$/i;
const MAKE_ANOTHER = "Make a new one in the inbox, on the project's Keys page.";

// The key a request carries, or null when it carries none.
export function keyOf(authorization: string | undefined): string | null {
  if (authorization === undefined) return null;
  return BEARER.exec(authorization.trim())?.[1] ?? "";
}

const dayWords = (at: Date) => at.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export async function readKey(store: Store, text: string, now: number): Promise<KeyRead> {
  if (!KEY_PATTERN.test(text)) return { refused: "This is not a Pinpoint key. A key starts with ppk_ and is shown once, when it is made." };
  const found = await store.findKey(tokenHash(text));
  if (!found) return { refused: `This key is not one this server knows. Check PINPOINT_KEY. ${MAKE_ANOTHER}` };
  if (found.turnedOff) return { refused: `This key was turned off. ${MAKE_ANOTHER}` };
  if (found.endsAt && found.endsAt.getTime() <= now) return { refused: `This key ran out on ${dayWords(found.endsAt)}. ${MAKE_ANOTHER}` };
  if (found.person.disabled) return { refused: "The person this key belongs to can no longer sign in, so the key no longer works." };
  const personHeld = found.person.owner ? EVERYTHING : found.member ? new Set(found.member.permissions) : null;
  if (!personHeld) return { refused: `The person this key belongs to is no longer on ${found.projectKey}, so the key no longer works.` };
  if (!found.rolePermissions) return { refused: `This key's role was deleted. ${MAKE_ANOTHER}` };
  await store.keyUsed(found.id);
  return { key: { id: found.id, projectKey: found.projectKey, person: found.person, held: keyHolds(found.rolePermissions, personHeld) } };
}
