// Who may do what (design.md 11.6, D-088, D-102), decided in this one place. A person's permissions
// on a project are their role's there; an Owner holds every permission on every project. Local mode
// (design.md 15) has two: the local person, who holds everything, and the agent, with the Agent
// role. A key (step 4) holds its role's permissions that its person still holds, less managing.
import { MANAGING, PERMISSIONS, type Permission } from "@pinpointjs/shared";

export type Held = ReadonlySet<Permission>;

export const EVERYTHING: Held = new Set(PERMISSIONS);

// What local mode's person holds (design.md 15): everything but passing comments on, as there is
// no one else to pass them to (D-155).
export const LOCAL_PERSON: Held = new Set(PERMISSIONS.filter((p) => p !== "pass_on"));

// The roles every project starts with. `key` stays when a project renames one.
export type DefaultRole = { key: string; name: string; permissions: readonly Permission[] };

export const DEFAULT_ROLES: readonly DefaultRole[] = [
  { key: "admin", name: "Admin", permissions: PERMISSIONS },
  { key: "developer", name: "Developer", permissions: ["view", "comment", "reply", "claim", "fix", "answer", "wont_do", "accept", "pass_on"] },
  { key: "reviewer", name: "Reviewer", permissions: ["view", "comment", "reply", "accept_own", "pass_on"] },
  // The default for a new key (D-086): it works on comments but does not close them. Answering a
  // question and marking won't do both close one, so a person decides.
  { key: "agent", name: "Agent", permissions: ["view", "reply", "claim", "fix"] },
  { key: "full_agent", name: "Full agent", permissions: ["view", "reply", "claim", "fix", "answer", "wont_do", "accept"] },
  { key: "ci", name: "CI", permissions: ["report"] },
];

// The default roles made for keys (step 4), not people: the people page does not offer them.
export const KEY_ROLES: ReadonlySet<string> = new Set(["agent", "full_agent", "ci"]);

function defaultRole(key: string): DefaultRole {
  const found = DEFAULT_ROLES.find((r) => r.key === key);
  if (!found) throw new Error(`Pinpoint: there is no default role "${key}".`);
  return found;
}

// What local mode's agent holds (D-079): the Agent role.
export const LOCAL_AGENT: Held = new Set(defaultRole("agent").permissions);

// What a key holds (design.md 11.6, limits 2 and 3), worked out on every request: its role's
// permissions that its person holds on its project today, and never one that manages who may do
// what. Lower the person's role and their keys are lowered with it.
const MANAGES: ReadonlySet<Permission> = new Set(MANAGING);
export function keyHolds(rolePermissions: readonly Permission[], personHeld: Held): Held {
  return new Set(rolePermissions.filter((p) => personHeld.has(p) && !MANAGES.has(p)));
}

// Who is asking. In local mode the agent says so with a header; in team mode it uses a key. Everyone
// else is a person.
export type ActorKind = "person" | "agent";

// What each permission lets one do, as the end of "... does not let you ...".
const DOING: Record<Permission, string> = {
  view: "see this project",
  comment: "comment on this project",
  reply: "reply on this project",
  claim: "claim comments or let go of them",
  release_any: "let go of someone else's claim",
  fix: "mark comments fixed",
  answer: "answer questions",
  wont_do: "mark comments won't do",
  accept: "accept fixes or reopen comments", // one's own, or anyone's with release_any (D-182)
  accept_own: "accept fixes of your own comments",
  pass_on: "pass comments on to someone else",
  report: "report builds and deploys",
  settings: "change this project's settings",
  people: "see or change this project's people",
  keys: "see or turn off other people's keys",
  roles: "change this project's roles",
};

// The two that close a comment: an agent is told to reply with its suggestion instead.
const CLOSES: Partial<Record<Permission, string>> = {
  answer: "answer",
  wont_do: "mark won't do",
};

// Why it was refused, and what to do instead, in plain English. `number` is the comment acted on.
export function whyNotAllowed(kind: ActorKind, permission: Permission, number: string | null): string {
  if (kind === "agent") {
    const doing = CLOSES[permission];
    if (doing && number) return `An agent may not ${doing} ${number}: that closes the comment, so a person decides. Reply with your suggestion instead.`;
    return `An agent may not ${DOING[permission]}.`;
  }
  return `Your role on this project does not let you ${DOING[permission]}. Ask one of its admins if you need to.`;
}
