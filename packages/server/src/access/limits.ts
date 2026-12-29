// The limits no setting can lift (design.md 11.6), for changes to a project's people (M3 step 3,
// D-103). Each answers null when the change is allowed, or why not, in plain English. The other two
// limits are about keys (step 4): a key never holds more than its person, and never manages anything.
// Requests made with a key are worked out in permissions.ts (keyHolds); making one is checked here.
import { MANAGING, type Permission } from "@pinpointjs/shared";
import type { Held } from "./permissions";

// Who is making the change.
export type Changer = { personId: string; owner: boolean; held: Held };

// A role, as the limits need it: `key` is "admin" for the Admin role.
export type RoleFacts = { name: string; key: string | null; permissions: readonly Permission[] };

const holdsAll = (held: Held, permissions: readonly Permission[]) => permissions.every((p) => held.has(p));

// Giving a role, by an invite or to someone on the project. Nobody gives more than they have, and
// only Owners make Admins.
export function whyNotGive(changer: Changer, role: RoleFacts): string | null {
  if (role.key === "admin" && !changer.owner) return "Only an Owner may make someone an Admin.";
  if (!holdsAll(changer.held, role.permissions)) return `The ${role.name} role can do things your role cannot, so you cannot give it.`;
  return null;
}

// Changing or removing someone on the project: not oneself (an admin who lowered themselves could
// not undo it), only Owners change or remove Admins, and nobody changes someone who can do more.
export function whyNotChange(changer: Changer, target: { personId: string; role: RoleFacts }): string | null {
  if (target.personId === changer.personId) return "You cannot change your own role or remove yourself. Ask another admin of this project.";
  if (target.role.key === "admin" && !changer.owner) return "Only an Owner may change or remove an Admin.";
  if (!holdsAll(changer.held, target.role.permissions)) return "This person's role can do things yours cannot, so you cannot change it.";
  return null;
}

// Making, changing or deleting a project's role (`roles`). The Admin role always holds everything;
// nobody changes a role that can do more than theirs, or puts in one what they cannot do.
export function whyNotShapeRole(changer: Changer, existing: RoleFacts | null, permissions: readonly Permission[] | null): string | null {
  if (existing?.key === "admin") return "The Admin role always holds everything, so it cannot be changed or deleted.";
  if (existing && !holdsAll(changer.held, existing.permissions)) return `The ${existing.name} role can do things yours cannot, so you cannot change it.`;
  if (permissions && !holdsAll(changer.held, permissions)) return "You can only put in a role what your own role lets you do.";
  return null;
}

// Giving a role to a new key (step 4). A key never manages anything, and a person's key never has a
// role that can do more than they can.
export function keyMayHave(role: RoleFacts): boolean {
  return role.key !== "admin" && !role.permissions.some((p) => (MANAGING as readonly Permission[]).includes(p));
}

export function whyNotKeyRole(changer: Changer, role: RoleFacts): string | null {
  if (!keyMayHave(role)) return `A key never manages people, roles, keys or settings, so it cannot have the ${role.name} role.`;
  if (!holdsAll(changer.held, role.permissions)) return `The ${role.name} role can do things your role cannot, so a key of yours cannot have it.`;
  return null;
}
