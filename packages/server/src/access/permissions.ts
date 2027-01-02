import { MANAGING, PERMISSIONS, type Permission } from "@pinpointjs/shared";

export type Held = ReadonlySet<Permission>;

export const EVERYTHING: Held = new Set(PERMISSIONS);

export const LOCAL_PERSON: Held = new Set(PERMISSIONS.filter((p) => p !== "pass_on"));

export type DefaultRole = { key: string; name: string; permissions: readonly Permission[] };

export const DEFAULT_ROLES: readonly DefaultRole[] = [
  { key: "admin", name: "Admin", permissions: PERMISSIONS },
  { key: "developer", name: "Developer", permissions: ["view", "comment", "reply", "claim", "fix", "answer", "wont_do", "accept", "pass_on"] },
  { key: "reviewer", name: "Reviewer", permissions: ["view", "comment", "reply", "accept_own", "pass_on"] },
  { key: "agent", name: "Agent", permissions: ["view", "reply", "claim", "fix"] },
  { key: "full_agent", name: "Full agent", permissions: ["view", "reply", "claim", "fix", "answer", "wont_do", "accept"] },
  { key: "ci", name: "CI", permissions: ["report"] },
];

export const KEY_ROLES: ReadonlySet<string> = new Set(["agent", "full_agent", "ci"]);

function defaultRole(key: string): DefaultRole {
  const found = DEFAULT_ROLES.find((r) => r.key === key);
  if (!found) throw new Error(`Pinpoint: there is no default role "${key}".`);
  return found;
}

export const LOCAL_AGENT: Held = new Set(defaultRole("agent").permissions);

const MANAGES: ReadonlySet<Permission> = new Set(MANAGING);
export function keyHolds(rolePermissions: readonly Permission[], personHeld: Held): Held {
  return new Set(rolePermissions.filter((p) => personHeld.has(p) && !MANAGES.has(p)));
}

export type ActorKind = "person" | "agent";

const DOING: Record<Permission, string> = {
  view: "see this project",
  comment: "comment on this project",
  reply: "reply on this project",
  claim: "claim comments or let go of them",
  release_any: "let go of someone else's claim",
  fix: "mark comments fixed",
  answer: "answer questions",
  wont_do: "mark comments won't do",
  accept: "accept fixes or reopen comments",
  accept_own: "accept fixes of your own comments",
  pass_on: "pass comments on to someone else",
  report: "report builds and deploys",
  settings: "change this project's settings",
  people: "see or change this project's people",
  keys: "see or turn off other people's keys",
  roles: "change this project's roles",
};

const CLOSES: Partial<Record<Permission, string>> = {
  answer: "answer",
  wont_do: "mark won't do",
};

export function whyNotAllowed(kind: ActorKind, permission: Permission, number: string | null): string {
  if (kind === "agent") {
    const doing = CLOSES[permission];
    if (doing && number) return `An agent may not ${doing} ${number}: that closes the comment, so a person decides. Reply with your suggestion instead.`;
    return `An agent may not ${DOING[permission]}.`;
  }
  return `Your role on this project does not let you ${DOING[permission]}. Ask one of its admins if you need to.`;
}
