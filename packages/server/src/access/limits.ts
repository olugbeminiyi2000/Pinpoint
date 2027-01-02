import { MANAGING, type Permission } from "@pinpointjs/shared";
import type { Held } from "./permissions";

export type Changer = { personId: string; owner: boolean; held: Held };

export type RoleFacts = { name: string; key: string | null; permissions: readonly Permission[] };

const holdsAll = (held: Held, permissions: readonly Permission[]) => permissions.every((p) => held.has(p));

export function whyNotGive(changer: Changer, role: RoleFacts): string | null {
  if (role.key === "admin" && !changer.owner) return "Only an Owner may make someone an Admin.";
  if (!holdsAll(changer.held, role.permissions)) return `The ${role.name} role can do things your role cannot, so you cannot give it.`;
  return null;
}

export function whyNotChange(changer: Changer, target: { personId: string; role: RoleFacts }): string | null {
  if (target.personId === changer.personId) return "You cannot change your own role or remove yourself. Ask another admin of this project.";
  if (target.role.key === "admin" && !changer.owner) return "Only an Owner may change or remove an Admin.";
  if (!holdsAll(changer.held, target.role.permissions)) return "This person's role can do things yours cannot, so you cannot change it.";
  return null;
}

export function whyNotShapeRole(changer: Changer, existing: RoleFacts | null, permissions: readonly Permission[] | null): string | null {
  if (existing?.key === "admin") return "The Admin role always holds everything, so it cannot be changed or deleted.";
  if (existing && !holdsAll(changer.held, existing.permissions)) return `The ${existing.name} role can do things yours cannot, so you cannot change it.`;
  if (permissions && !holdsAll(changer.held, permissions)) return "You can only put in a role what your own role lets you do.";
  return null;
}

export function keyMayHave(role: RoleFacts): boolean {
  return role.key !== "admin" && !role.permissions.some((p) => (MANAGING as readonly Permission[]).includes(p));
}

export function whyNotKeyRole(changer: Changer, role: RoleFacts): string | null {
  if (!keyMayHave(role)) return `A key never manages people, roles, keys or settings, so it cannot have the ${role.name} role.`;
  if (!holdsAll(changer.held, role.permissions)) return `The ${role.name} role can do things your role cannot, so a key of yours cannot have it.`;
  return null;
}
